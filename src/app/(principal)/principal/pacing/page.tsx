import { Suspense } from "react";

import { PacingDashboard } from "@/components/pacing-dashboard";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "School pacing · School Performance Hub" };

type Search = PageProps<"/principal/pacing">["searchParams"];

// The same dashboard as the HOD's, across every department (role matrix v1.0: Principal, all).
async function Dashboard({ searchParams }: { searchParams: Search }) {
  const session = await requireRole(["principal"], "/principal/pacing");
  return (
    <PacingDashboard session={session} params={await searchParams} basePath="/principal/pacing" />
  );
}

export default function PrincipalPacingPage({ searchParams }: { searchParams: Search }) {
  return (
    <RoleShell title="School pacing" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading pacing…</p>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </RoleShell>
  );
}
