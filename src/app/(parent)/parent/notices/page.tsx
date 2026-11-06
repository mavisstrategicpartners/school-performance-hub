import { Suspense } from "react";

import { NoticeFeed } from "@/components/notices";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Notices · School Performance Hub" };

// Notices for parents: the whole school's, and parents' (narrowed to their children's grades).
async function Feed() {
  const session = await requireRole(["parent"], "/parent/notices");
  return <NoticeFeed session={session} />;
}

export default function ParentNoticesPage() {
  return (
    <RoleShell title="Parent" nav={navFor("parent")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Feed />
      </Suspense>
    </RoleShell>
  );
}
