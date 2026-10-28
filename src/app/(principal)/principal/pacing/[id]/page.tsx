import { Suspense } from "react";

import { PacingDetail } from "@/components/pacing-detail";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Class pacing · School Performance Hub" };

type Params = PageProps<"/principal/pacing/[id]">["params"];

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["principal"], `/principal/pacing/${id}`);
  return (
    <PacingDetail
      session={session}
      classSubjectId={id}
      backHref="/principal/pacing"
      backLabel="School pacing"
    />
  );
}

export default function PrincipalPacingDetailPage({ params }: { params: Params }) {
  return (
    <RoleShell title="School pacing" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Detail params={params} />
      </Suspense>
    </RoleShell>
  );
}
