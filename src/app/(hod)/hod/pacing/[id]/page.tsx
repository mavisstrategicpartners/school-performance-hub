import { Suspense } from "react";

import { PacingDetail } from "@/components/pacing-detail";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Class pacing · School Performance Hub" };

type Params = PageProps<"/hod/pacing/[id]">["params"];

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["hod"], `/hod/pacing/${id}`);
  return (
    <PacingDetail
      session={session}
      classSubjectId={id}
      backHref="/hod/pacing"
      backLabel="Department pacing"
    />
  );
}

export default function HODPacingDetailPage({ params }: { params: Params }) {
  return (
    <RoleShell title="Department pacing" nav={navFor("hod")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Detail params={params} />
      </Suspense>
    </RoleShell>
  );
}
