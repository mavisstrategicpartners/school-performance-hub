import { Suspense } from "react";

import { CurriculumTopics } from "@/components/curriculum-topics";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Curriculum · School Performance Hub" };

type Search = PageProps<"/hod/curriculum">["searchParams"];

// HODs manage topics for their own departments' subjects (role matrix v1.0).
async function Curriculum({ searchParams }: { searchParams: Search }) {
  const session = await requireRole(["hod"], "/hod/curriculum");
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Curriculum</h1>
        <p className="text-sm text-muted-foreground">
          Topics for your department&apos;s subjects, per grade and week of the term.
        </p>
      </div>
      <CurriculumTopics session={session} params={await searchParams} />
    </>
  );
}

export default function HODCurriculumPage({ searchParams }: { searchParams: Search }) {
  return (
    <RoleShell title="Curriculum" nav={navFor("hod")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Curriculum searchParams={searchParams} />
      </Suspense>
    </RoleShell>
  );
}
