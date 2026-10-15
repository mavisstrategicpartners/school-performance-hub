import "server-only";

import type { z } from "zod";

import { subjectInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { assertInSchool } from "./links";
import { NotFoundError, tenant } from "./tenant";

export async function listSubjects(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  return prisma.subject.findMany({
    where: { schoolId, archivedAt: null },
    orderBy: { name: "asc" },
    include: { department: { select: { id: true, name: true } } },
  });
}

export async function getSubject(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  const subject = await prisma.subject.findFirst({ where: { id, schoolId } });
  if (!subject) throw new NotFoundError("subject");
  return subject;
}

export async function createSubject(session: SessionContext, input: z.input<typeof subjectInput>) {
  const { schoolId } = tenant(session);
  await authorize(session, "create", { type: "structure" });
  const data = subjectInput.parse(input);
  return prisma.$transaction(async (tx) => {
    await assertInSchool(tx, "department", schoolId, data.departmentId);
    const subject = await tx.subject.create({ data: { ...data, schoolId } });
    await audit(
      {
        session,
        action: "subject.create",
        resource: { type: "Subject", id: subject.id },
        after: subject,
      },
      tx,
    );
    return subject;
  });
}

export async function updateSubject(
  session: SessionContext,
  id: string,
  input: Partial<z.input<typeof subjectInput>>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "structure" });
  const data = subjectInput.partial().parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.subject.findFirst({ where: { id, schoolId } });
    if (!before) throw new NotFoundError("subject");
    if (data.departmentId) await assertInSchool(tx, "department", schoolId, data.departmentId);
    const after = await tx.subject.update({ where: { id: before.id }, data });
    await audit(
      { session, action: "subject.update", resource: { type: "Subject", id }, before, after },
      tx,
    );
    return after;
  });
}
