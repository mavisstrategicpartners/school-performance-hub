import { Suspense } from "react";

import { PacingDashboard } from "@/components/pacing-dashboard";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Department pacing · School Performance Hub" };

type Search = PageProps<"/hod/pacing">["searchParams"];

// The HOD's red/amber/green dashboard for their own departments.
async function Dashboard({ searchParams }: { searchParams: Search }) {
  const session = await requireRole(["hod"], "/hod/pacing");
  return <PacingDashboard session={session} params={await searchParams} basePath="/hod/pacing" />;
}

export default function HODPacingPage({ searchParams }: { searchParams: Search }) {
  return (
    <RoleShell title="Department pacing" nav={navFor("hod")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading pacing…</p>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </RoleShell>
  );
}
