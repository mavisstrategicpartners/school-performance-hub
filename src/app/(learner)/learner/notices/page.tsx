import { Suspense } from "react";

import { NoticeFeed } from "@/components/notices";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Notices · School Performance Hub" };

// Notices for learners: the whole school's, and learners' (narrowed to their grade).
async function Feed() {
  const session = await requireRole(["learner"], "/learner/notices");
  return <NoticeFeed session={session} />;
}

export default function LearnerNoticesPage() {
  return (
    <RoleShell title="Learner" nav={navFor("learner")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Feed />
      </Suspense>
    </RoleShell>
  );
}
