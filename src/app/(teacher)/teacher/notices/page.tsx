import { Suspense } from "react";

import { NoticeFeed } from "@/components/notices";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Notices · School Performance Hub" };

// Notices for staff: everything aimed at the whole school or at staff.
async function Feed() {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/notices");
  return <NoticeFeed session={session} />;
}

export default function TeacherNoticesPage() {
  return (
    <RoleShell title="Notices" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Feed />
      </Suspense>
    </RoleShell>
  );
}
