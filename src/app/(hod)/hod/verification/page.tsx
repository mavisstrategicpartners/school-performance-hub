import { Suspense } from "react";

import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { VerificationQueue } from "@/components/verification-queue";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Verification · School Performance Hub" };

// Missed-lesson reports about lessons in the HOD's own departments: decides them (never their own).
async function Queue() {
  const session = await requireRole(["hod"], "/hod/verification");
  return <VerificationQueue session={session} />;
}

export default function HODVerificationPage() {
  return (
    <RoleShell title="Verification" nav={navFor("hod")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Queue />
      </Suspense>
    </RoleShell>
  );
}
