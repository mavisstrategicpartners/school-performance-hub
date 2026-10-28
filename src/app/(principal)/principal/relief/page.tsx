import { Suspense } from "react";

import { ReliefBoard } from "@/components/relief-board";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Relief · School Performance Hub" };

// Today's uncovered classes for the whole school: records staff status and assigns relief.
async function Board() {
  const session = await requireRole(["principal"], "/principal/relief");
  return <ReliefBoard session={session} />;
}

export default function PrincipalReliefPage() {
  return (
    <RoleShell title="Relief" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Board />
      </Suspense>
    </RoleShell>
  );
}
