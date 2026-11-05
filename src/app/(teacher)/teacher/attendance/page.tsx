import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { RegisterForm } from "@/components/early-warning-actions";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/guards";
import { getRegister, listRegisterClasses } from "@/server/db/attendance";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

export const metadata = { title: "Attendance · School Performance Hub" };

type Search = PageProps<"/teacher/attendance">["searchParams"];

// Today's register for a class the member teaches. Everyone starts present; change the absent and
// late ones and save. Saving again replaces today's marks.
async function Register({ searchParams }: { searchParams: Search }) {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/attendance");
  const classes = await listRegisterClasses(session);
  const params = await searchParams;
  const classId =
    typeof params.classId === "string" && params.classId ? params.classId : classes[0]?.id;
  if (!classId) {
    return <p className="text-sm text-muted-foreground">You don&apos;t teach any classes.</p>;
  }
  const register = await getRegister(session, classId).catch((error) => {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    if (error instanceof NotFoundError) redirect("/teacher/attendance");
    throw error;
  });
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Attendance</h1>
        <p className="text-sm text-muted-foreground">
          {formatDate(register.date)} · {register.class.name} ·{" "}
          {register.taken ? "register taken (saving again replaces it)" : "not taken yet"}
        </p>
      </div>
      {classes.length > 1 && (
        <nav aria-label="Classes" className="flex flex-wrap gap-2">
          {classes.map((c) => (
            <Link
              key={c.id}
              href={`/teacher/attendance?classId=${c.id}`}
              aria-current={c.id === classId ? "page" : undefined}
              className={cn(
                "rounded-md border px-2.5 py-1 text-sm",
                c.id === classId ? "bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              {c.name}
            </Link>
          ))}
        </nav>
      )}
      {!register.open ? (
        <p className="text-sm text-muted-foreground">There&apos;s no school day today.</p>
      ) : register.learners.length === 0 ? (
        <p className="text-sm text-muted-foreground">This class has no learners.</p>
      ) : (
        <RegisterForm key={classId} classId={classId} learners={register.learners} />
      )}
    </>
  );
}

export default function AttendancePage({ searchParams }: { searchParams: Search }) {
  return (
    <RoleShell title="Attendance" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Register searchParams={searchParams} />
      </Suspense>
    </RoleShell>
  );
}
