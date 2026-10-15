import Link from "next/link";
import { Suspense } from "react";

import { requireSystemAdmin } from "@/server/auth/guards";
import { listLearners } from "@/server/db/learnerProfile";

import { Empty, Loading, PageTitle, Section, SystemFrame } from "../../../parts";

export const metadata = { title: "Support view: learners · System administration" };

async function Learners() {
  const session = await requireSystemAdmin("/system/support/view/learners");
  if (!session.support) {
    return (
      <Empty>
        No active support session.{" "}
        <Link href="/system/support" className="underline underline-offset-4">
          Start one
        </Link>{" "}
        to view a school’s content.
      </Empty>
    );
  }
  const learners = await listLearners(session);
  return (
    <>
      <SystemFrame session={session} />
      <PageTitle
        title={`Learners · ${session.support.schoolName}`}
        description="Support view · read-only · this page view is recorded"
      />
      <Section title={`Learners (${learners.length})`}>
        {learners.length === 0 ? (
          <Empty>No learners.</Empty>
        ) : (
          <ul aria-label="Learners" className="flex flex-col divide-y text-sm">
            {learners.map((l) => (
              <li key={l.id} className="py-1.5">
                {l.lastName}, {l.firstName}{" "}
                <span className="text-muted-foreground">· {l.admissionNumber}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

export default function SupportLearnersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Learners />
    </Suspense>
  );
}
