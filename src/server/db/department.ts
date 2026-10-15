import "server-only";

import type { z } from "zod";

import { departmentInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { assertSchoolMember } from "./links";
import { NotFoundError, tenant } from "./tenant";

export async function listDepartments(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  return prisma.department.findMany({
    where: { schoolId, archivedAt: null },
    orderBy: { name: "asc" },
    include: { hod: { select: { id: true, user: { select: { name: true } } } } },
  });
}

export async function getDepartment(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  const department = await prisma.department.findFirst({ where: { id, schoolId } });
  if (!department) throw new NotFoundError("department");
  return department;
}

export async function createDepartment(
  session: SessionContext,
  input: z.input<typeof departmentInput>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "create", { type: "structure" });
  const data = departmentInput.parse(input);
  return prisma.$transaction(async (tx) => {
    await assertSchoolMember(tx, schoolId, data.hodMembershipId, ["hod"], "HOD");
    const department = await tx.department.create({
      data: { schoolId, name: data.name, hodMembershipId: data.hodMembershipId ?? null },
    });
    await audit(
      {
        session,
        action: "department.create",
        resource: { type: "Department", id: department.id },
        after: department,
      },
      tx,
    );
    return department;
  });
}

export async function updateDepartment(
  session: SessionContext,
  id: string,
  input: Partial<z.input<typeof departmentInput>>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "structure" });
  const data = departmentInput.partial().parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.department.findFirst({ where: { id, schoolId } });
    if (!before) throw new NotFoundError("department");
    await assertSchoolMember(tx, schoolId, data.hodMembershipId, ["hod"], "HOD");
    const after = await tx.department.update({ where: { id: before.id }, data });
    await audit(
      { session, action: "department.update", resource: { type: "Department", id }, before, after },
      tx,
    );
    return after;
  });
}
