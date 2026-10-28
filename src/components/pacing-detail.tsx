import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { formatDate } from "@/lib/dates";
import { LESSON_REASON_LABELS } from "@/lib/validation";
import type { SessionContext } from "@/server/auth/types";
import { getPacingDetail } from "@/server/db/pacing";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

import { AlertBadge } from "./pacing-badge";
import { PacingNoteForm } from "./pacing-note-form";
import { PacingNotes } from "./pacing-notes";

// One class-subject's pacing in full, for its teacher, their HOD and the Principal: the plan with
// what is done, lessons not done, and the comment thread with the form the viewer may use.
export async function PacingDetail({
  session,
  classSubjectId,
  backHref,
  backLabel,
}: {
  session: SessionContext;
  classSubjectId: string;
  backHref: string;
  backLabel: string;
}) {
  const { date, term, week, row, topics, missed } = await getPacingDetail(
    session,
    classSubjectId,
  ).catch((error) => {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const back = (
    <Link href={backHref} className="text-sm text-link underline-offset-4 hover:underline">
      ← {backLabel}
    </Link>
  );
  if (!term || !week || !row) {
    return (
      <>
        {back}
        <p className="text-sm text-muted-foreground">No term is running today.</p>
      </>
    );
  }
  const hasReview = row.notes.some((n) => n.kind !== "response");

  return (
    <>
      {back}
      <div className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl font-semibold">
            {row.subjectName} · {row.className}
          </h1>
          <AlertBadge alert={row.alert} pace={row.pace} weeksBehind={row.weeksBehind} />
        </div>
        <p className="text-sm text-muted-foreground">
          {row.teacherName} · {term.name} {term.academicYear}, week {week} · {formatDate(date)}
        </p>
        <p className="text-sm">
          <strong>{row.done}</strong> of {row.total} topics done · expected by now:{" "}
          {row.byLastWeek === row.byThisWeek
            ? row.byThisWeek
            : `${row.byLastWeek}–${row.byThisWeek}`}
          {row.notDone ? ` · ${row.notDone} lesson${row.notDone === 1 ? "" : "s"} not done` : ""}
        </p>
      </div>

      <section className="flex flex-col gap-3 rounded-lg border p-4" aria-labelledby="pd-notes">
        <h2 id="pd-notes" className="font-medium">
          Comments
        </h2>
        <PacingNotes notes={row.notes} />
        {row.canComment && <PacingNoteForm classSubjectId={row.id} mode="review" />}
        {row.canRespond &&
          (hasReview ? (
            <PacingNoteForm classSubjectId={row.id} mode="respond" />
          ) : (
            <p className="text-xs text-muted-foreground">
              You can respond here once your HOD or the Principal comments.
            </p>
          ))}
      </section>

      <section className="flex flex-col gap-2 rounded-lg border p-4" aria-labelledby="pd-plan">
        <h2 id="pd-plan" className="font-medium">
          Term plan
        </h2>
        {topics.length === 0 ? (
          <p className="text-sm text-muted-foreground">No topics planned for this term yet.</p>
        ) : (
          <ol aria-label="Topics" className="flex flex-col divide-y text-sm">
            {topics.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="text-muted-foreground">Week {t.week} · </span>
                  {t.title}
                </span>
                <span
                  className={
                    t.doneOn
                      ? "shrink-0 text-xs text-success-strong"
                      : t.week < week
                        ? "shrink-0 text-xs font-medium text-warning-strong"
                        : "shrink-0 text-xs text-muted-foreground"
                  }
                >
                  {t.doneOn
                    ? `Done ${formatDate(t.doneOn)}`
                    : t.week < week
                      ? "Overdue"
                      : "Not yet"}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {missed.length > 0 && (
        <section className="flex flex-col gap-2 rounded-lg border p-4" aria-labelledby="pd-missed">
          <h2 id="pd-missed" className="font-medium">
            Lessons not done
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {missed.map((m) => (
              <li key={m.id}>
                {formatDate(m.date)}: {LESSON_REASON_LABELS[m.reason]}
                {m.reasonNote ? ` (${m.reasonNote})` : ""} · recovery {formatDate(m.recoveryDate)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
