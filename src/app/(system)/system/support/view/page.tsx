import Link from "next/link";
import { Suspense } from "react";

import { requireSystemAdmin } from "@/server/auth/guards";
import { listClasses } from "@/server/db/class";
import { listGrades } from "@/server/db/grade";
import { listSubjects } from "@/server/db/subject";

import { Empty, Loading, PageTitle, Section, SystemFrame } from "../../parts";

export const metadata = { title: "Support view · System administration" };

// Read-only view of the support session's school. Data comes from the normal tenant data layer;
// can() lets the platform actor read it only while support mode is active, only in this school.
async function Overview() {
  const session = await requireSystemAdmin("/system/support/view");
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
  const [grades, classes, subjects] = await Promise.all([
    listGrades(session),
    listClasses(session),
    listSubjects(session),
  ]);
  return (
    <>
      <SystemFrame session={session} />
      <PageTitle title={session.support.schoolName} description="Support view · read-only" />
      <Section title={`Classes (${classes.length})`}>
        {classes.length === 0 ? (
          <Empty>No classes.</Empty>
        ) : (
          <ul aria-label="Classes" className="flex flex-wrap gap-2 text-sm">
            {classes.map((c) => (
              <li key={c.id} className="rounded border px-2 py-1">
                {c.name}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={`Grades (${grades.length}) and subjects (${subjects.length})`}>
        <p className="text-sm">{grades.map((g) => g.name).join(", ") || "No grades."}</p>
        <p className="text-sm text-muted-foreground">
          {subjects.map((s) => s.name).join(", ") || "No subjects."}
        </p>
      </Section>
      <Link href="/system/support/view/learners" className="text-sm underline underline-offset-4">
        Learners
      </Link>
    </>
  );
}

export default function SupportViewPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Overview />
    </Suspense>
  );
}
