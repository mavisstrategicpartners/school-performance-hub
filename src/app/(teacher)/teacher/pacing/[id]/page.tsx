import { Suspense } from "react";

import { PacingDetail } from "@/components/pacing-detail";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Class pacing · School Performance Hub" };

type Params = PageProps<"/teacher/pacing/[id]">["params"];

// One of the teacher's own classes: the plan, lessons not done, and their HOD's comments with a
// response box. The data layer refuses classes that aren't theirs.
async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["teacher", "hod", "principal"], `/teacher/pacing/${id}`);
  return (
    <PacingDetail
      session={session}
      classSubjectId={id}
      backHref="/teacher/pacing"
      backLabel="My pacing"
    />
  );
}

export default function TeacherPacingDetailPage({ params }: { params: Params }) {
  return (
    <RoleShell title="My pacing" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Detail params={params} />
      </Suspense>
    </RoleShell>
  );
}
