import "server-only";

import type { z } from "zod";

import { classSubjectInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { assertInSchool, assertSchoolMember } from "./links";
import { NotFoundError, tenant } from "./tenant";

const TEACHING_ROLES = ["teacher", "hod", "principal"] as const;

export async function listClassSubjects(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  return prisma.classSubject.findMany({
    where: { schoolId, archivedAt: null },
    orderBy: [{ class: { name: "asc" } }, { subject: { name: "asc" } }],
    include: {
      class: { select: { id: true, name: true } },
      subject: { select: { id: true, name: true } },
      teacher: { select: { id: true, user: { select: { name: true } } } },
    },
  });
}

export async function getClassSubject(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  const found = await prisma.classSubject.findFirst({ where: { id, schoolId } });
  if (!found) throw new NotFoundError("class subject");
  return found;
}

// Links a subject to a class and (optionally) its teacher. Re-assigning an existing pair updates
// the teacher; both paths are audited with before/after.
export async function assignClassSubject(
  session: SessionContext,
  input: z.input<typeof classSubjectInput>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "structure" });
  const data = classSubjectInput.parse(input);
  return prisma.$transaction(async (tx) => {
    await assertInSchool(tx, "class", schoolId, data.classId);
    await assertInSchool(tx, "subject", schoolId, data.subjectId);
    await assertSchoolMember(tx, schoolId, data.teacherMembershipId, TEACHING_ROLES, "Teacher");

    const before = await tx.classSubject.findFirst({
      where: { schoolId, classId: data.classId, subjectId: data.subjectId },
    });
    const teacherMembershipId = data.teacherMembershipId ?? null;
    const after = before
      ? await tx.classSubject.update({
          where: { id: before.id },
          data: { teacherMembershipId, archivedAt: null },
        })
      : await tx.classSubject.create({
          data: { schoolId, classId: data.classId, subjectId: data.subjectId, teacherMembershipId },
        });

    await audit(
      {
        session,
        action: before ? "classSubject.update" : "classSubject.create",
        resource: { type: "ClassSubject", id: after.id },
        before: before ?? undefined,
        after,
      },
      tx,
    );
    return after;
  });
}
