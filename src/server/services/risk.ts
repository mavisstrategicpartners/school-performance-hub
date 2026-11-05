// Learner early-warning rules, pure so they can be unit-tested (mvp-plan week 8). The data layer
// (src/server/db/risk.ts) counts each learner's recent attendance and missed work and asks these.
//
// The thresholds below are provisional until MSP confirms them (like the pace thresholds).
// Marks import comes later; for now the indicators are attendance and missed work only.

/** Indicators look back this many calendar days, up to and including today (about 4 school weeks). */
export const RISK_WINDOW_DAYS = 28;

// PROVISIONAL (pending MSP): every threshold lives here; change them only here.
export const RISK_RULES = {
  /** Attendance rate (present + late, over days recorded) below these → amber / red. */
  attendance: { amber: 0.9, red: 0.8 },
  /** Fewer recorded days than this and attendance isn't judged yet. */
  minDaysRecorded: 5,
  /** Unresolved missed work due in the window, at least these → amber / red. */
  missedWork: { amber: 2, red: 4 },
} as const;

export type Risk = "green" | "amber" | "red";

export const RISK_LABELS: Record<Risk, string> = {
  green: "On track",
  amber: "Watch",
  red: "At risk",
};

export type RiskFacts = {
  present: number;
  late: number;
  absent: number;
  /** Unresolved missed work due within the window. */
  missedWork: number;
};

const RANK: Record<Risk, number> = { green: 0, amber: 1, red: 2 };
const worst = (a: Risk, b: Risk): Risk => (RANK[a] >= RANK[b] ? a : b);

/**
 * A learner's level and the visible reasons for it. Each indicator gives its own level; the
 * learner's level is the worst of them. Reasons list only indicators at amber or red.
 */
export function riskOf(f: RiskFacts): { risk: Risk; reasons: string[] } {
  const reasons: string[] = [];
  let risk: Risk = "green";

  const days = f.present + f.late + f.absent;
  if (days >= RISK_RULES.minDaysRecorded) {
    const rate = (f.present + f.late) / days;
    const level: Risk =
      rate < RISK_RULES.attendance.red
        ? "red"
        : rate < RISK_RULES.attendance.amber
          ? "amber"
          : "green";
    if (level !== "green") {
      reasons.push(
        `Absent ${f.absent} of ${days} school days (${Math.round(rate * 100)}% attendance)`,
      );
      risk = worst(risk, level);
    }
  }

  const work: Risk =
    f.missedWork >= RISK_RULES.missedWork.red
      ? "red"
      : f.missedWork >= RISK_RULES.missedWork.amber
        ? "amber"
        : "green";
  if (work !== "green") {
    reasons.push(`${f.missedWork} pieces of work not handed in`);
    risk = worst(risk, work);
  }

  return { risk, reasons };
}

/** Red first, then amber, then green. */
export const riskOrder = (r: Risk) => 2 - RANK[r];
