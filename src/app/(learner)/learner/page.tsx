import { Suspense } from "react";

import { ReportLesson } from "@/components/missed-lesson-actions";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { formatDate } from "@/lib/dates";
import { requireRole } from "@/server/auth/guards";
import { type LearnerLesson, getLearnerLessons } from "@/server/db/missedLesson";

export const metadata = { title: "Learner · School Performance Hub" };

function Lesson({ lesson }: { lesson: LearnerLesson }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <span className="font-mono text-xs text-muted-foreground">
        {lesson.period.startTime}–{lesson.period.endTime} · {lesson.period.name}
      </span>
      <span className="font-medium">{lesson.subjectName}</span>
      {lesson.canReport ? (
        <ReportLesson slotId={lesson.id} subject={lesson.subjectName} />
      ) : (
        lesson.note && <p className="text-sm text-muted-foreground">{lesson.note}</p>
      )}
    </li>
  );
}

// A learner's home: today's lessons for their class, where they can report that a scheduled lesson
// did not take place, and their own reports' status.
async function Home() {
  const session = await requireRole(["learner"], "/learner");
  const { date, term, hasClass, lessons, reports, reportsToday, limit } =
    await getLearnerLessons(session);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Today&apos;s lessons</h1>
        <p className="text-sm text-muted-foreground">
          {formatDate(date)}
          {term ? ` · ${term.name} ${term.academicYear}` : ""}
        </p>
      </div>
      {!hasClass ? (
        <p className="text-sm text-muted-foreground">
          You aren&apos;t in a class yet. Ask the school office.
        </p>
      ) : lessons.length === 0 ? (
        <p className="text-sm text-muted-foreground">No lessons today.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            If a scheduled lesson did not take place, you can report it. You can send {limit}{" "}
            reports a day ({reportsToday} sent today).
          </p>
          <ol aria-label="Today's lessons" className="flex flex-col gap-2">
            {lessons.map((l) => (
              <Lesson key={l.id} lesson={l} />
            ))}
          </ol>
        </>
      )}
      <section className="flex flex-col gap-3" aria-labelledby="my-reports">
        <h2 id="my-reports" className="font-medium">
          My reports
        </h2>
        {reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">No reports in the last 30 days.</p>
        ) : (
          <ul aria-label="My reports" className="flex flex-col divide-y text-sm">
            {reports.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 py-2">
                <span>
                  {r.subjectName}
                  <span className="block text-xs text-muted-foreground">
                    {formatDate(r.date)} · {r.period.name}
                  </span>
                </span>
                <span className="shrink-0 text-muted-foreground">{r.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function LearnerHomePage() {
  return (
    <RoleShell title="Learner" nav={navFor("learner")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Home />
      </Suspense>
    </RoleShell>
  );
}
