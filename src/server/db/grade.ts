import "server-only";

import type { z } from "zod";

import { gradeInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { NotFoundError, tenant } from "./tenant";

export async function listGrades(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  return prisma.grade.findMany({
    where: { schoolId, archivedAt: null },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getGrade(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  const grade = await prisma.grade.findFirst({ where: { id, schoolId } });
  if (!grade) throw new NotFoundError("grade");
  return grade;
}

export async function createGrade(session: SessionContext, input: z.input<typeof gradeInput>) {
  const { schoolId } = tenant(session);
  await authorize(session, "create", { type: "structure" });
  const data = gradeInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const grade = await tx.grade.create({ data: { ...data, schoolId } });
    await audit(
      { session, action: "grade.create", resource: { type: "Grade", id: grade.id }, after: grade },
      tx,
    );
    return grade;
  });
}

export async function updateGrade(
  session: SessionContext,
  id: string,
  input: Partial<z.input<typeof gradeInput>>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "structure" });
  const data = gradeInput.partial().parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.grade.findFirst({ where: { id, schoolId } });
    if (!before) throw new NotFoundError("grade");
    const after = await tx.grade.update({ where: { id: before.id }, data });
    await audit(
      { session, action: "grade.update", resource: { type: "Grade", id }, before, after },
      tx,
    );
    return after;
  });
}

export async function archiveGrade(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "structure" });
  return prisma.$transaction(async (tx) => {
    const before = await tx.grade.findFirst({ where: { id, schoolId, archivedAt: null } });
    if (!before) throw new NotFoundError("grade");
    const after = await tx.grade.update({
      where: { id: before.id },
      data: { archivedAt: new Date() },
    });
    await audit(
      { session, action: "grade.archive", resource: { type: "Grade", id }, before, after },
      tx,
    );
    return after;
  });
}
