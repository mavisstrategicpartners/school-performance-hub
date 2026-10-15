import Link from "next/link";
import { Suspense } from "react";

import { requireSchoolAdmin } from "@/server/auth/guards";
import { listClasses } from "@/server/db/class";
import { listDepartments } from "@/server/db/department";
import { listGrades } from "@/server/db/grade";
import { listInvitations } from "@/server/db/invitation";
import { listMembers } from "@/server/db/membership";
import { getActiveSchool } from "@/server/db/school";
import { listSubjects } from "@/server/db/subject";

import { Loading, PageTitle } from "./section";

export const metadata = { title: "School setup · School Performance Hub" };

async function Overview() {
  const session = await requireSchoolAdmin();
  const [school, members, invitations, grades, classes, departments, subjects] = await Promise.all([
    getActiveSchool(session),
    listMembers(session),
    listInvitations(session),
    listGrades(session),
    listClasses(session),
    listDepartments(session),
    listSubjects(session),
  ]);
  const stats = [
    {
      label: "Members",
      value: members.filter((m) => m.status === "active").length,
      href: "/admin/people",
    },
    {
      label: "Pending invitations",
      value: invitations.filter((i) => i.status === "pending").length,
      href: "/admin/people",
    },
    { label: "Grades", value: grades.length, href: "/admin/structure" },
    { label: "Classes", value: classes.length, href: "/admin/structure" },
    { label: "Departments", value: departments.length, href: "/admin/structure" },
    { label: "Subjects", value: subjects.length, href: "/admin/structure" },
  ];
  return (
    <>
      <PageTitle
        title={school.name}
        description={`${school.type === "PUBLIC" ? "Public" : "Private"} school · fictional data only`}
      />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <li key={s.label}>
            <Link href={s.href} className="flex flex-col rounded-lg border p-3 hover:bg-muted">
              <span className="text-2xl font-semibold">{s.value}</span>
              <span className="text-sm text-muted-foreground">{s.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function AdminHome() {
  return (
    <Suspense fallback={<Loading />}>
      <Overview />
    </Suspense>
  );
}
