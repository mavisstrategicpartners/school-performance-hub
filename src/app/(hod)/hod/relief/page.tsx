import { Suspense } from "react";

import { ReliefBoard } from "@/components/relief-board";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Relief · School Performance Hub" };

// Today's uncovered classes for lessons in the HOD's own departments: assigns relief.
async function Board() {
  const session = await requireRole(["hod"], "/hod/relief");
  return <ReliefBoard session={session} />;
}

export default function HODReliefPage() {
  return (
    <RoleShell title="Relief" nav={navFor("hod")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Board />
      </Suspense>
    </RoleShell>
  );
}
