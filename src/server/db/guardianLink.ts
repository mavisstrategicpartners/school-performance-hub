import "server-only";

import type { z } from "zod";

import { guardianLinkInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { assertInSchool, assertSchoolMember } from "./links";
import { ForbiddenError, tenant } from "./tenant";

// Parent ↔ learner links. Only School Admin creates them; they are what lets a parent see a child.

export async function linkGuardian(
  session: SessionContext,
  input: z.input<typeof guardianLinkInput>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "user" });
  const data = guardianLinkInput.parse(input);
  return prisma.$transaction(async (tx) => {
    await assertInSchool(tx, "learner", schoolId, data.learnerId);
    await assertSchoolMember(tx, schoolId, data.parentMembershipId, ["parent"], "Parent");
    const link = await tx.guardianLink.create({ data: { ...data, schoolId } });
    await audit(
      {
        session,
        action: "guardianLink.create",
        resource: { type: "GuardianLink", id: link.id },
        after: link,
      },
      tx,
    );
    return link;
  });
}

// All links (optionally for one learner). School Admin and Principal.
export async function listGuardianLinks(
  session: SessionContext,
  options: { learnerId?: string } = {},
) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "user" });
  return prisma.guardianLink.findMany({
    where: { schoolId, ...(options.learnerId ? { learnerId: options.learnerId } : {}) },
    select: {
      id: true,
      relationship: true,
      learner: { select: { id: true, firstName: true, lastName: true } },
      parent: { select: { id: true, user: { select: { name: true, email: true } } } },
    },
  });
}

// A parent's own children, and nothing else.
export async function listMyChildren(session: SessionContext) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (actor.role !== "parent") throw new ForbiddenError("only parents have linked children");
  return prisma.learnerProfile.findMany({
    where: { schoolId, id: { in: [...actor.linkedLearnerIds] }, archivedAt: null },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      class: { select: { id: true, name: true } },
    },
    orderBy: { firstName: "asc" },
  });
}
