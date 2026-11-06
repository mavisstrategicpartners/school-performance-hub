import { Suspense } from "react";

import { TeacherAppointments } from "@/components/appointments";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Parent meetings · School Performance Hub" };

// A Teacher, HOD or Principal offers meeting times and answers parents' bookings.
async function Content() {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/appointments");
  return <TeacherAppointments session={session} />;
}

export default function TeacherAppointmentsPage() {
  return (
    <RoleShell title="Parent meetings" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Content />
      </Suspense>
    </RoleShell>
  );
}
