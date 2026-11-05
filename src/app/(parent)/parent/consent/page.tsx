import { Suspense } from "react";

import { MyConsentForms } from "@/components/consent";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Consent forms · School Performance Hub" };

// Consent forms for the parent's linked children: give, refuse or withdraw, per child.
async function Forms() {
  const session = await requireRole(["parent"], "/parent/consent");
  return <MyConsentForms session={session} />;
}

export default function ParentConsentPage() {
  return (
    <RoleShell title="Parent" nav={navFor("parent")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Forms />
      </Suspense>
    </RoleShell>
  );
}
