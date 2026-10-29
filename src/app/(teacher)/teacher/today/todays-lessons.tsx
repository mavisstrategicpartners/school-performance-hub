import { Suspense } from "react";

import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { formatDate } from "@/lib/dates";
import type { Role } from "@/lib/roles";
import { requireRole } from "@/server/auth/guards";
import { getTodaysLessons } from "@/server/db/lessonRecord";

import { LessonCard } from "./lesson-card";

async function Today({ allowed, path }: { allowed: Role[]; path: string }) {
  const session = await requireRole(allowed, path);
  const { date, term, week, lessons } = await getTodaysLessons(session);
  const marked = lessons.filter((l) => l.record).length;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Today&apos;s lessons</h1>
        <p className="text-sm text-muted-foreground">
          {formatDate(date)}
          {term && week ? ` · ${term.name} ${term.academicYear}, week ${week}` : ""}
          {lessons.length ? ` · ${marked} of ${lessons.length} marked` : ""} · {session.user.name}
        </p>
      </div>
      {!term ? (
        <p className="text-sm text-muted-foreground">No term is running today.</p>
      ) : lessons.length === 0 ? (
        <p className="text-sm text-muted-foreground">You have no lessons on the timetable today.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {lessons.map((lesson) => (
            <LessonCard key={lesson.id} lesson={lesson} today={date} />
          ))}
        </ol>
      )}
    </>
  );
}

// Shared by /teacher (the Teacher's home, teachers only) and /teacher/today (anyone who teaches).
export function TodaysLessons({ allowed, path }: { allowed: Role[]; path: string }) {
  return (
    <RoleShell title="Today's lessons" nav={navFor("teacher")}>
      <Suspense
        fallback={<p className="text-sm text-muted-foreground">Loading today&apos;s lessons…</p>}
      >
        <Today allowed={allowed} path={path} />
      </Suspense>
    </RoleShell>
  );
}
