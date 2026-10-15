import "server-only";

import type { z } from "zod";

import { classInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { assertInSchool, assertSchoolMember } from "./links";
import { NotFoundError, tenant } from "./tenant";

const REGISTER_TEACHER_ROLES = ["teacher", "hod", "principal"] as const;

export async function listClasses(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  return prisma.class.findMany({
    where: { schoolId, archivedAt: null },
    orderBy: [{ academicYear: "desc" }, { name: "asc" }],
    include: { grade: { select: { id: true, name: true } } },
  });
}

export async function getClass(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  const found = await prisma.class.findFirst({ where: { id, schoolId } });
  if (!found) throw new NotFoundError("class");
  return found;
}

export async function createClass(session: SessionContext, input: z.input<typeof classInput>) {
  const { schoolId } = tenant(session);
  await authorize(session, "create", { type: "structure" });
  const data = classInput.parse(input);
  return prisma.$transaction(async (tx) => {
    await assertInSchool(tx, "grade", schoolId, data.gradeId);
    await assertSchoolMember(
      tx,
      schoolId,
      data.registerTeacherMembershipId,
      REGISTER_TEACHER_ROLES,
      "Register teacher",
    );
    const created = await tx.class.create({
      data: {
        ...data,
        registerTeacherMembershipId: data.registerTeacherMembershipId ?? null,
        schoolId,
      },
    });
    await audit(
      {
        session,
        action: "class.create",
        resource: { type: "Class", id: created.id },
        after: created,
      },
      tx,
    );
    return created;
  });
}

export async function updateClass(
  session: SessionContext,
  id: string,
  input: Partial<z.input<typeof classInput>>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "structure" });
  const data = classInput.partial().parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.class.findFirst({ where: { id, schoolId } });
    if (!before) throw new NotFoundError("class");
    if (data.gradeId) await assertInSchool(tx, "grade", schoolId, data.gradeId);
    await assertSchoolMember(
      tx,
      schoolId,
      data.registerTeacherMembershipId,
      REGISTER_TEACHER_ROLES,
      "Register teacher",
    );
    const after = await tx.class.update({ where: { id: before.id }, data });
    await audit(
      { session, action: "class.update", resource: { type: "Class", id }, before, after },
      tx,
    );
    return after;
  });
}
