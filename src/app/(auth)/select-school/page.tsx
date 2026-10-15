import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/roles";
import { getSessionContext } from "@/server/auth/session";
import { listMySchools } from "@/server/db/membership";

import { SchoolChoice } from "./school-choice";

export const metadata = { title: "Choose a school · School Performance Hub" };

async function Schools() {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  if (session.support) {
    return (
      <p className="text-sm">
        You’re in support mode for {session.support.schoolName}. Exit support mode before choosing
        one of your own schools.{" "}
        <Link href="/system/support" className="underline underline-offset-4">
          Go to support mode
        </Link>
      </p>
    );
  }
  const schools = await listMySchools(session.user.id);
  if (schools.length === 0) {
    return session.user.isSystemAdmin ? (
      <p className="text-sm">
        You aren’t a member of any school.{" "}
        <Link href="/system" className="underline underline-offset-4">
          Go to system administration
        </Link>
      </p>
    ) : (
      <p className="text-sm">
        Your account isn’t linked to a school yet. Ask your school admin for an invitation.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {schools.map((s) => (
        <li key={s.schoolId}>
          <SchoolChoice
            schoolId={s.schoolId}
            label={`${s.schoolName} · ${ROLE_LABELS[s.role]}`}
            current={s.schoolId === session.activeSchoolId}
          />
        </li>
      ))}
    </ul>
  );
}

export default function SelectSchoolPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose a school</CardTitle>
        <CardDescription>Everything you see next belongs to the school you choose.</CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<p className="text-sm">Loading your schools…</p>}>
          <Schools />
        </Suspense>
      </CardContent>
    </Card>
  );
}
