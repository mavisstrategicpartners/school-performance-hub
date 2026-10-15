import "server-only";

import type { SchoolType } from "@/generated/prisma/client";
import { audit } from "@/server/audit";

import { prisma } from "./client";

export type { SchoolType };

// ─── Bootstrapping a school (system actions) ───────────────
// There is no "create school" screen in the MVP. A school and its first School Admin are created
// by the bootstrap script (and by test fixtures). These are system-actor writes, still audited.

export async function createSchool(input: { name: string; slug: string; type: SchoolType }) {
  return prisma.$transaction(async (tx) => {
    const school = await tx.school.create({ data: input });
    await audit(
      {
        session: { system: "bootstrap", schoolId: school.id },
        action: "school.create",
        resource: { type: "School", id: school.id },
        after: school,
      },
      tx,
    );
    return school;
  });
}

export async function createFirstAdminMembership(input: { schoolId: string; userId: string }) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.membership.count({ where: { schoolId: input.schoolId } });
    if (existing > 0) throw new Error("School already has members; invite admins instead.");
    const membership = await tx.membership.create({
      data: { schoolId: input.schoolId, userId: input.userId, role: "admin" },
    });
    await audit(
      {
        session: { system: "bootstrap", schoolId: input.schoolId },
        action: "membership.create",
        resource: { type: "Membership", id: membership.id },
        after: membership,
        meta: { via: "bootstrap", actingUserId: input.userId },
      },
      tx,
    );
    return membership;
  });
}
