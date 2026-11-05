import { Suspense } from "react";

import { ConsentBoard } from "@/components/consent";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Consent forms · School Performance Hub" };

// The Principal sends consent forms and follows the answers (the Admin too, in /admin/consent).
async function Board() {
  const session = await requireRole(["principal"], "/principal/consent");
  return <ConsentBoard session={session} basePath="/principal/consent" />;
}

export default function PrincipalConsentPage() {
  return (
    <RoleShell title="Principal" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Board />
      </Suspense>
    </RoleShell>
  );
}
