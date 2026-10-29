import { Suspense } from "react";

import { CurriculumTopics } from "@/components/curriculum-topics";
import { requireSchoolAdmin } from "@/server/auth/guards";

import { Loading, PageTitle } from "../section";

export const metadata = { title: "Curriculum · School setup" };

type Search = PageProps<"/admin/curriculum">["searchParams"];

async function Curriculum({ searchParams }: { searchParams: Search }) {
  const session = await requireSchoolAdmin();
  return <CurriculumTopics session={session} params={await searchParams} />;
}

export default function CurriculumPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <PageTitle
        title="Curriculum"
        description="Topics per subject, grade and week of the term. Teachers pick from these when they mark a lesson done."
      />
      <Suspense fallback={<Loading />}>
        <Curriculum searchParams={searchParams} />
      </Suspense>
    </>
  );
}
