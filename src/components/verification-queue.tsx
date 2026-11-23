import Link from "next/link";
import { redirect } from "next/navigation";

import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { LESSON_REASON_LABELS } from "@/lib/validation";
import type { SessionContext } from "@/server/auth/types";
import { type QueueCase, getVerificationQueue } from "@/server/db/missedLesson";
import { ForbiddenError } from "@/server/db/tenant";
import { CASE_STATUS_LABELS, type CaseStatus, PATTERN_RULE } from "@/server/services/verification";

import { DecideCase } from "./missed-lesson-actions";

// Status with words, never colour alone (docs/architecture.md, theme rules).
export const CASE_TINT: Record<CaseStatus, string> = {
  open: "bg-warning-soft text-warning-strong",
  upheld: "bg-destructive text-destructive-foreground",
  dismissed: "bg-success-soft text-success-strong",
};

// The HOD's (own departments) or Principal's (whole school) verification queue: open missed-lesson
// cases first, with who reported (G-01: HOD and Principal only), the teacher's response and the
// lesson record; then recent decisions; then pattern flags for review.
export async function VerificationQueue({ session }: { session: SessionContext }) {
  const { cases, flags } = await getVerificationQueue(session).catch((error) => {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    throw error;
  });
  const open = cases.filter((c) => c.status === "open");
  const decided = cases.filter((c) => c.status !== "open");

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Verification</h1>
        <p className="text-sm text-muted-foreground">
          Learners&apos; &quot;scheduled lesson did not take place&quot; reports. Only an upheld
          decision changes a lesson record. Reports about your own lessons are under Lesson reports.
        </p>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="vq-flags">
        <h2 id="vq-flags" className="font-medium">
          Pattern flags
        </h2>
        {flags.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No teacher has {PATTERN_RULE.upheld} or more upheld reports in the last{" "}
            {PATTERN_RULE.days} days.
          </p>
        ) : (
          <ul aria-label="Pattern flags" className="flex flex-col divide-y rounded-lg border">
            {flags.map((f) => (
              <li key={f.teacherMembershipId} className="flex justify-between gap-3 p-3 text-sm">
                <span className="font-medium">{f.teacherName}</span>
                <span className="text-muted-foreground">
                  {f.upheld} upheld in {PATTERN_RULE.days} days · for review, not discipline
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="vq-open">
        <h2 id="vq-open" className="font-medium">
          Open ({open.length})
        </h2>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open reports.</p>
        ) : (
          <ol aria-label="Open reports" className="flex flex-col gap-2">
            {open.map((c) => (
              <Case key={c.id} c={c} />
            ))}
          </ol>
        )}
      </section>

      {decided.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="vq-decided">
          <h2 id="vq-decided" className="font-medium">
            Decided in the last 30 days
          </h2>
          <ol aria-label="Decided reports" className="flex flex-col gap-2">
            {decided.map((c) => (
              <Case key={c.id} c={c} />
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function Case({ c }: { c: QueueCase }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="font-mono text-xs text-muted-foreground">
            {formatDate(c.date)} · {c.period.startTime}–{c.period.endTime} · {c.period.name}
          </span>
          <span className="font-medium">
            {c.subjectName} · {c.className}
          </span>
          <span className="text-sm text-muted-foreground">{c.teacherName}</span>
        </div>
        <span
          className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", CASE_TINT[c.status])}
        >
          {CASE_STATUS_LABELS[c.status]}
        </span>
      </div>
      <p className="text-sm">
        <strong>
          {c.reporters.length} learner{c.reporters.length === 1 ? "" : "s"}
        </strong>{" "}
        reported it: {c.reporters.join(", ")}
      </p>
      <p className="text-sm text-muted-foreground">
        Lesson record:{" "}
        {!c.record
          ? "not marked"
          : c.record.status === "done"
            ? "marked done"
            : `not done (${LESSON_REASON_LABELS[c.record.reason!]}${c.record.reasonNote ? `: ${c.record.reasonNote}` : ""})`}
      </p>
      <div className="rounded-md bg-muted p-2 text-sm">
        {c.response ? (
          <>
            <span className="font-medium">Teacher&apos;s response:</span> {c.response}
          </>
        ) : c.awaitingResponse ? (
          <span className="text-muted-foreground">
            Waiting for the teacher&apos;s response (until {c.responseDue}).
          </span>
        ) : (
          <span className="text-muted-foreground">The teacher did not respond.</span>
        )}
      </div>
      {c.decisionNote && (
        <p className="text-sm">
          <span className="font-medium">Decision:</span> {c.decisionNote}
        </p>
      )}
      {c.canDecide && (
        <DecideCase caseId={c.id} lessonDate={c.date} needsRecoveryDate={c.needsRecoveryDate} />
      )}
      {/* Follow-up for learners who missed the lesson: a person chooses; never automatic. */}
      {c.status === "upheld" && (
        <Link
          href={`/teacher/referrals/new?source=verification&ref=${c.id}`}
          className="self-start text-sm text-link underline-offset-4 hover:underline"
        >
          Start a referral for a learner in {c.className}
        </Link>
      )}
    </li>
  );
}
