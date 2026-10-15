import { Suspense } from "react";

import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { TimetableWeek } from "@/components/timetable-week";
import { ROLE_LABELS } from "@/lib/roles";
import { requireRole } from "@/server/auth/guards";
import { getCurrentTerm } from "@/server/db/term";
import { listPeriods } from "@/server/db/timetablePeriod";
import { getTimetableForTeacher } from "@/server/db/timetableSlot";

export const metadata = { title: "My timetable · School Performance Hub" };

// Everyone who teaches (teacher, HOD, principal) sees their own week here.
async function MyWeek() {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/timetable");
  const term = await getCurrentTerm(session);
  if (!term) {
    return <p className="text-sm text-muted-foreground">No term has been set up yet.</p>;
  }
  const [periods, entries] = await Promise.all([
    listPeriods(session),
    getTimetableForTeacher(session, session.membershipId!, term.id),
  ]);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">My timetable</h1>
        <p className="text-sm text-muted-foreground">
          {term.name} {term.academicYear} · {entries.length} lessons a week · {session.user.name} (
          {ROLE_LABELS[session.role!]})
        </p>
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You have no lessons on the timetable this term.
        </p>
      ) : (
        <TimetableWeek periods={periods} entries={entries} show="class" label="My week" />
      )}
    </>
  );
}

export default function TeacherTimetablePage() {
  return (
    <RoleShell title="My timetable" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your timetable…</p>}>
        <MyWeek />
      </Suspense>
    </RoleShell>
  );
}
