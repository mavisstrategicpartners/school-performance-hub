import { Suspense } from "react";

import { NoticeDetail } from "@/components/notices";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Notice · School Performance Hub" };

type Params = PageProps<"/principal/notices/[id]">["params"];

// One notice: who has acknowledged it and who hasn't yet.
async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["principal"], `/principal/notices/${id}`);
  return <NoticeDetail session={session} noticeId={id} basePath="/principal/notices" />;
}

export default function PrincipalNoticePage({ params }: { params: Params }) {
  return (
    <RoleShell title="Principal" nav={navFor("principal")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Detail params={params} />
      </Suspense>
    </RoleShell>
  );
}
