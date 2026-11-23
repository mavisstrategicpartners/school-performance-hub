import { Suspense } from "react";

import { ExceptionsDashboard } from "@/components/exceptions-dashboard";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "HOD · School Performance Hub" };

// The HOD's home: their departments' exceptions and trends (week 10).
async function Dashboard() {
  const session = await requireRole(["hod"], "/hod");
  return <ExceptionsDashboard session={session} base="/hod" />;
}

export default function HODHomePage() {
  return (
    <RoleShell title="HOD" nav={navFor("hod")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Dashboard />
      </Suspense>
    </RoleShell>
  );
}
