import "server-only";

import type { z } from "zod";

import { dbDate } from "@/lib/dates";
import { termInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export async function listTerms(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  return prisma.term.findMany({
    where: { schoolId },
    orderBy: [{ academicYear: "desc" }, { number: "asc" }],
  });
}

// The term to show by default: the one running today, else the next to start, else the latest.
// Any member of the school may know this (it carries no personal data).
export async function getCurrentTerm(session: SessionContext, today = new Date()) {
  const { schoolId } = tenant(session);
  if (!session.membershipId) throw new ForbiddenError("no membership in this school");
  // Today in the school's timezone: between 00:00 and 02:00 SAST, UTC's date is still yesterday.
  const day = dbDate(await schoolToday(schoolId, today));
  return (
    (await prisma.term.findFirst({
      where: { schoolId, startDate: { lte: day }, endDate: { gte: day } },
    })) ??
    (await prisma.term.findFirst({
      where: { schoolId, startDate: { gt: day } },
      orderBy: { startDate: "asc" },
    })) ??
    (await prisma.term.findFirst({ where: { schoolId }, orderBy: { startDate: "desc" } }))
  );
}

export async function getTerm(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "structure" });
  const term = await prisma.term.findFirst({ where: { id, schoolId } });
  if (!term) throw new NotFoundError("term");
  return term;
}

export async function createTerm(session: SessionContext, input: z.input<typeof termInput>) {
  const { schoolId } = tenant(session);
  await authorize(session, "create", { type: "structure" });
  const data = termInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const term = await tx.term.create({ data: { ...data, schoolId } });
    await audit(
      { session, action: "term.create", resource: { type: "Term", id: term.id }, after: term },
      tx,
    );
    return term;
  });
}

export async function updateTerm(
  session: SessionContext,
  id: string,
  input: z.input<typeof termInput>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "structure" });
  const data = termInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.term.findFirst({ where: { id, schoolId } });
    if (!before) throw new NotFoundError("term");
    const after = await tx.term.update({ where: { id: before.id }, data });
    await audit(
      { session, action: "term.update", resource: { type: "Term", id }, before, after },
      tx,
    );
    return after;
  });
}
