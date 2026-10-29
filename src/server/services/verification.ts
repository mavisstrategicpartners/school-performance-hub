// Missed-lesson report rules, pure so they can be unit-tested (mvp-plan week 7). The data layer
// (src/server/db/missedLesson.ts) loads the facts and asks these functions.
//
// The numbers below are provisional until MSP confirms them (like the pace thresholds).

/** A learner may report at most this many lessons per school day. */
export const REPORTS_PER_DAY = 3;

/** The teacher's right of response: a decision waits this long for it, unless they respond sooner. */
export const RESPONSE_WINDOW_HOURS = 48;

/** A teacher is flagged for review after this many upheld cases within this many days. */
export const PATTERN_RULE = { upheld: 3, days: 28 } as const;

export type CaseStatus = "open" | "upheld" | "dismissed";

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  open: "Open",
  upheld: "Upheld: did not take place",
  dismissed: "Dismissed: took place",
};

// What a learner sees about their own report: the status only, never the outcome (role matrix
// v1.0: "own submissions, status only").
export const LEARNER_STATUS_LABELS: Record<CaseStatus, string> = {
  open: "Under review",
  upheld: "Reviewed",
  dismissed: "Reviewed",
};

/** Learners can report a lesson once its period has started (times are "HH:MM", school time). */
export const hasStarted = (periodStart: string, nowTime: string) => nowTime >= periodStart;

/** When the teacher's response window closes. */
export const responseDueAt = (openedAt: Date) =>
  new Date(openedAt.getTime() + RESPONSE_WINDOW_HOURS * 3_600_000);

/**
 * A case can be decided once the teacher has responded, or once their response window has closed
 * without a response.
 */
export function readyToDecide(c: { createdAt: Date; respondedAt: Date | null }, now: Date) {
  return c.respondedAt !== null || now >= responseDueAt(c.createdAt);
}

export type PatternFlag = { teacherMembershipId: string; upheld: number };

/**
 * Teachers with at least PATTERN_RULE.upheld upheld cases dated within the last PATTERN_RULE.days
 * days (up to and including `today`, "YYYY-MM-DD"). Most first. A flag asks for a review; it never
 * triggers discipline on its own.
 */
export function patternFlags(
  cases: readonly { teacherMembershipId: string; date: string; status: CaseStatus }[],
  today: string,
): PatternFlag[] {
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - (PATTERN_RULE.days - 1));
  const since = from.toISOString().slice(0, 10);
  const counts = new Map<string, number>();
  for (const c of cases) {
    if (c.status !== "upheld" || c.date < since || c.date > today) continue;
    counts.set(c.teacherMembershipId, (counts.get(c.teacherMembershipId) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, upheld]) => upheld >= PATTERN_RULE.upheld)
    .map(([teacherMembershipId, upheld]) => ({ teacherMembershipId, upheld }))
    .sort((a, b) => b.upheld - a.upheld);
}
