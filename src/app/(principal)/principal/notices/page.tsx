import { Suspense } from "react";

import { NoticeBoard } from "@/components/notices";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Notices · School Performance Hub" };

// The Principal publishes and withdraws notices (G-05; the Admin does too, in /admin/notices).
async function Board() {
  const session = await requireRole(["principal"], "/principal/notices");
  return <NoticeBoard session={session} basePath="/principal/notices" />;
}

export default function PrincipalNoticesPage() {
  return (
    <RoleShell title="Principal" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Board />
      </Suspense>
    </RoleShell>
  );
}
