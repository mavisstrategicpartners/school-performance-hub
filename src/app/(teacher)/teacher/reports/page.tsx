import { Suspense } from "react";

import { RespondToCase } from "@/components/missed-lesson-actions";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { CASE_TINT } from "@/components/verification-queue";
import { formatDate } from "@/lib/dates";
import type { Role } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/guards";
import { type MyCase, getMyCases } from "@/server/db/missedLesson";
import { CASE_STATUS_LABELS } from "@/server/services/verification";

export const metadata = { title: "Lesson reports · School Performance Hub" };

const TEACHING: Role[] = ["teacher", "hod", "principal"];

// Learners' "did not take place" reports about the signed-in member's own lessons: the lesson and
// how many reported it, never who (G-01). The teacher responds once, before the decision.
function Case({ c }: { c: MyCase }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="font-mono text-xs text-muted-foreground">
            {formatDate(c.date)} · {c.period.startTime}–{c.period.endTime} · {c.period.name}
          </span>
          <h2 className="font-semibold">
            {c.subjectName} · {c.className}
          </h2>
        </div>
        <span
          className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", CASE_TINT[c.status])}
        >
          {CASE_STATUS_LABELS[c.status]}
        </span>
      </div>
      <p className="text-sm">
        {c.reports} learner{c.reports === 1 ? "" : "s"} reported that this lesson did not take
        place.
      </p>
      {c.response ? (
        <p className="rounded-md bg-muted p-2 text-sm">
          <span className="font-medium">Your response:</span> {c.response}
        </p>
      ) : c.canRespond ? (
        <>
          <p className="text-sm text-muted-foreground">
            You can respond until {c.responseDue}. Your HOD decides after that.
          </p>
          <RespondToCase caseId={c.id} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">You did not respond.</p>
      )}
      {c.decisionNote && (
        <p className="text-sm">
          <span className="font-medium">Decision:</span> {c.decisionNote}
        </p>
      )}
    </li>
  );
}

async function Cases() {
  const session = await requireRole(TEACHING, "/teacher/reports");
  const cases = await getMyCases(session);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Lesson reports</h1>
        <p className="text-sm text-muted-foreground">
          Reports from learners that one of your lessons did not take place, from the last 30 days.
          You see how many learners reported it, not who.
        </p>
      </div>
      {cases.length === 0 ? (
        <p className="text-sm text-muted-foreground">No reports about your lessons.</p>
      ) : (
        <ol aria-label="Reports about my lessons" className="flex flex-col gap-3">
          {cases.map((c) => (
            <Case key={c.id} c={c} />
          ))}
        </ol>
      )}
    </>
  );
}

export default function TeacherReportsPage() {
  return (
    <RoleShell title="Lesson reports" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Cases />
      </Suspense>
    </RoleShell>
  );
}
