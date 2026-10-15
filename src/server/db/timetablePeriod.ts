import "server-only";

import type { z } from "zod";

import { periodInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { NotFoundError, tenant } from "./tenant";

// The school's bell schedule. Part of the school structure: staff read, School Admin writes.

export async function listPeriods(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  return prisma.timetablePeriod.findMany({
    where: { schoolId, archivedAt: null },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getPeriod(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  const period = await prisma.timetablePeriod.findFirst({ where: { id, schoolId } });
  if (!period) throw new NotFoundError("period");
  return period;
}

export async function createPeriod(session: SessionContext, input: z.input<typeof periodInput>) {
  const { schoolId } = tenant(session);
  await authorize(session, "create", { type: "structure" });
  const data = periodInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const period = await tx.timetablePeriod.create({ data: { ...data, schoolId } });
    await audit(
      {
        session,
        action: "timetablePeriod.create",
        resource: { type: "TimetablePeriod", id: period.id },
        after: period,
      },
      tx,
    );
    return period;
  });
}

export async function updatePeriod(
  session: SessionContext,
  id: string,
  input: z.input<typeof periodInput>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "structure" });
  const data = periodInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.timetablePeriod.findFirst({ where: { id, schoolId } });
    if (!before) throw new NotFoundError("period");
    const after = await tx.timetablePeriod.update({ where: { id: before.id }, data });
    await audit(
      {
        session,
        action: "timetablePeriod.update",
        resource: { type: "TimetablePeriod", id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
