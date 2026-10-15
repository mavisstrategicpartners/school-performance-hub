import "server-only";

import type { z } from "zod";

import { learnerInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { type AnyActor, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { authorize, learnerFacts, loadActor } from "./actor";
import { prisma } from "./client";
import { assertInSchool, assertSchoolMember } from "./links";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

const learnerView = {
  id: true,
  firstName: true,
  lastName: true,
  admissionNumber: true,
  classId: true,
  membershipId: true,
  class: { select: { id: true, name: true } },
} as const;

// Whole-roster access (manage people): School Admin and Principal.
const canSeeRoster = (actor: AnyActor, schoolId: string) =>
  can(actor, "read", { type: "user", schoolId });

// Learners in the school, or in one class. Admin/Principal see everyone; a teacher or HOD sees a
// class only if they may read learners in it (they teach it / their department teaches it).
// Learners and parents never get lists.
export async function listLearners(session: SessionContext, options: { classId?: string } = {}) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (!canSeeRoster(actor, schoolId)) {
    if (!options.classId) throw new ForbiddenError("read learner list");
    const subjects = await prisma.classSubject.findMany({
      where: { schoolId, classId: options.classId, archivedAt: null },
      select: { subject: { select: { departmentId: true } } },
    });
    const allowed = can(actor, "read", {
      type: "learnerProfile",
      schoolId,
      learnerId: "",
      classIds: [options.classId],
      departmentIds: subjects.map((s) => s.subject.departmentId),
    });
    if (!allowed || actor.role === "learner" || actor.role === "parent") {
      throw new ForbiddenError("read learner list");
    }
  }
  return prisma.learnerProfile.findMany({
    where: { schoolId, archivedAt: null, ...(options.classId ? { classId: options.classId } : {}) },
    select: learnerView,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
}

export async function getLearnerProfile(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  const facts = await learnerFacts(schoolId, id);
  if (!facts) throw new NotFoundError("learner");
  const actor = await loadActor(session);
  if (
    !canSeeRoster(actor, schoolId) &&
    !can(actor, "read", { type: "learnerProfile", schoolId, ...facts })
  ) {
    throw new ForbiddenError("read learnerProfile");
  }
  return prisma.learnerProfile.findFirstOrThrow({ where: { id, schoolId }, select: learnerView });
}

export async function createLearnerProfile(
  session: SessionContext,
  input: z.input<typeof learnerInput>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "create", { type: "user" });
  const data = learnerInput.parse(input);
  return prisma.$transaction(async (tx) => {
    await assertInSchool(tx, "class", schoolId, data.classId);
    await assertSchoolMember(tx, schoolId, data.membershipId, ["learner"], "Learner account");
    const learner = await tx.learnerProfile.create({
      data: { ...data, membershipId: data.membershipId ?? null, schoolId },
    });
    await audit(
      {
        session,
        action: "learnerProfile.create",
        resource: { type: "LearnerProfile", id: learner.id },
        after: learner,
      },
      tx,
    );
    return learner;
  });
}

// Move class, correct details, or link the learner's login account.
export async function updateLearnerProfile(
  session: SessionContext,
  id: string,
  input: Partial<z.input<typeof learnerInput>>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "user" });
  const data = learnerInput.partial().parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.learnerProfile.findFirst({ where: { id, schoolId } });
    if (!before) throw new NotFoundError("learner");
    if (data.classId) await assertInSchool(tx, "class", schoolId, data.classId);
    await assertSchoolMember(tx, schoolId, data.membershipId, ["learner"], "Learner account");
    const after = await tx.learnerProfile.update({ where: { id: before.id }, data });
    await audit(
      {
        session,
        action: "learnerProfile.update",
        resource: { type: "LearnerProfile", id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
