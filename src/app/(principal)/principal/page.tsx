import { Suspense } from "react";

import { ExceptionsDashboard } from "@/components/exceptions-dashboard";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Principal · School Performance Hub" };

// The Principal's home: the whole school's exceptions and trends (week 10).
async function Dashboard() {
  const session = await requireRole(["principal"], "/principal");
  return <ExceptionsDashboard session={session} base="/principal" />;
}

export default function PrincipalHomePage() {
  return (
    <RoleShell title="Principal" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Dashboard />
      </Suspense>
    </RoleShell>
  );
}
