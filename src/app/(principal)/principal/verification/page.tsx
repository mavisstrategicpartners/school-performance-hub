import { Suspense } from "react";

import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { VerificationQueue } from "@/components/verification-queue";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Verification · School Performance Hub" };

// Missed-lesson reports for the whole school, including reports about HODs' lessons.
async function Queue() {
  const session = await requireRole(["principal"], "/principal/verification");
  return <VerificationQueue session={session} />;
}

export default function PrincipalVerificationPage() {
  return (
    <RoleShell title="Verification" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Queue />
      </Suspense>
    </RoleShell>
  );
}
