import { redirect } from "next/navigation";

import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { SessionContext } from "@/server/auth/types";
import { type ReliefLesson, getReliefBoard } from "@/server/db/relief";
import { ForbiddenError } from "@/server/db/tenant";
import { type Cover, STAFF_STATUS_LABELS } from "@/server/services/relief";

import { AssignRelief, DecideRelief, StaffStatusForm } from "./relief-actions";

// Red / amber / green with words, never colour alone (docs/architecture.md, theme rules).
const COVER: Record<Cover, [string, string]> = {
  uncovered: ["Uncovered", "bg-destructive text-destructive-foreground"],
  pending: ["Awaiting confirmation", "bg-warning-soft text-warning-strong"],
  covered: ["Covered", "bg-success-soft text-success-strong"],
};

// Today's relief board for the Principal (whole school), the Admin (whole school; confirms) and
// HODs (own departments). getReliefBoard decides what each may see and do.
// `heading` is off where the page already has its own title (the Admin area).
export async function ReliefBoard({
  session,
  heading = true,
}: {
  session: SessionContext;
  heading?: boolean;
}) {
  const board = await getReliefBoard(session).catch((error) => {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    throw error;
  });
  const { date, term, lessons, statuses, staff, canRecordStatus } = board;
  const uncovered = lessons.filter((l) => l.cover === "uncovered").length;

  return (
    <>
      <div className="flex flex-col gap-1">
        {heading && <h1 className="text-xl font-semibold">Relief</h1>}
        <p className="text-sm text-muted-foreground">
          {formatDate(date)}
          {term ? ` · ${term.name} ${term.academicYear}` : ""}
          {lessons.length ? ` · ${uncovered} of ${lessons.length} uncovered` : ""}
        </p>
      </div>

      {!term ? (
        <p className="text-sm text-muted-foreground">No term is running today.</p>
      ) : (
        <section className="flex flex-col gap-3" aria-labelledby="rb-lessons">
          <h2 id="rb-lessons" className="font-medium">
            Lessons needing cover today
          </h2>
          {lessons.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No lessons need cover: nobody who teaches today is on leave or duty.
            </p>
          ) : (
            <ol aria-label="Lessons needing cover" className="flex flex-col gap-2">
              {lessons.map((lesson) => (
                <Lesson key={lesson.id} lesson={lesson} />
              ))}
            </ol>
          )}
        </section>
      )}

      {canRecordStatus && (
        <section className="flex flex-col gap-3 rounded-lg border p-4" aria-labelledby="rb-status">
          <h2 id="rb-status" className="font-medium">
            Staff status today
          </h2>
          <p className="text-xs text-muted-foreground">
            Everyone is present unless recorded here. Recording again replaces today&apos;s status.
          </p>
          <StaffStatusForm staff={staff} />
          {statuses.length > 0 && (
            <ul aria-label="Staff away today" className="flex flex-col divide-y text-sm">
              {statuses.map((s) => (
                <li key={s.membershipId} className="flex justify-between gap-3 py-2">
                  <span>
                    {s.name}
                    {s.note ? (
                      <span className="block text-xs text-muted-foreground">{s.note}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {STAFF_STATUS_LABELS[s.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

function Lesson({ lesson }: { lesson: ReliefLesson }) {
  const [label, tint] = COVER[lesson.cover];
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="font-mono text-xs text-muted-foreground">
            {lesson.period.startTime}–{lesson.period.endTime} · {lesson.period.name}
          </span>
          <span className="font-medium">
            {lesson.subjectName} · {lesson.className}
          </span>
          <span className="text-sm text-muted-foreground">
            {lesson.teacherName} ({STAFF_STATUS_LABELS[lesson.teacherStatus].toLowerCase()})
          </span>
        </div>
        <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", tint)}>
          {label}
        </span>
      </div>
      {lesson.relief && (
        <p className="text-sm">
          Relief: <strong>{lesson.relief.name}</strong>
          <span className="text-muted-foreground"> · assigned by {lesson.relief.assignedBy}</span>
        </p>
      )}
      {lesson.canAssign && <AssignRelief slotId={lesson.id} suggestions={lesson.suggestions} />}
      {lesson.canConfirm && lesson.relief && <DecideRelief reliefId={lesson.relief.id} />}
    </li>
  );
}
