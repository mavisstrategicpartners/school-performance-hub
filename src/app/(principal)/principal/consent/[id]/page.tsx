import { Suspense } from "react";

import { ConsentDetail } from "@/components/consent";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Consent form · School Performance Hub" };

type Params = PageProps<"/principal/consent/[id]">["params"];

// One consent form: every learner it covers, with the current answer.
async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["principal"], `/principal/consent/${id}`);
  return <ConsentDetail session={session} requestId={id} basePath="/principal/consent" />;
}

export default function PrincipalConsentFormPage({ params }: { params: Params }) {
  return (
    <RoleShell title="Principal" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Detail params={params} />
      </Suspense>
    </RoleShell>
  );
}
