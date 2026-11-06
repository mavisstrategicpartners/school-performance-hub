import { Suspense } from "react";

import { ParentAppointments } from "@/components/appointments";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Meetings · School Performance Hub" };

// A parent books, moves or cancels meetings with their children's teachers.
async function Content() {
  const session = await requireRole(["parent"], "/parent/appointments");
  return <ParentAppointments session={session} />;
}

export default function ParentAppointmentsPage() {
  return (
    <RoleShell title="Parent" nav={navFor("parent")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Content />
      </Suspense>
    </RoleShell>
  );
}
