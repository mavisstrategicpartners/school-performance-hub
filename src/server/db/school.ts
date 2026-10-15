import "server-only";

import type { z } from "zod";

import { schoolSettingsInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { findActiveMembership } from "./membership";
import { ForbiddenError, tenant } from "./tenant";

// ─── Active school ─────────────────────────────────────────

// Name/type of the signed-in member's active school, for page headers. Any member may see this.
export async function getActiveSchool(session: SessionContext) {
  const { schoolId } = tenant(session);
  if (!session.membershipId) throw new ForbiddenError("no membership in this school");
  return prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { id: true, name: true, slug: true, type: true, timezone: true },
  });
}

export async function updateSchoolSettings(
  session: SessionContext,
  input: z.input<typeof schoolSettingsInput>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "school" });
  const data = schoolSettingsInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.school.findUniqueOrThrow({ where: { id: schoolId } });
    const after = await tx.school.update({ where: { id: schoolId }, data });
    await audit(
      {
        session,
        action: data.type && data.type !== before.type ? "school.type_change" : "school.update",
        resource: { type: "School", id: schoolId },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// ─── Session school switch ─────────────────────────────────
// Checks the user really belongs to the target school before Better Auth sets
// Session.activeSchoolId, and records the switch in that school's audit log.
export async function assertCanEnterSchool(userId: string, schoolId: string) {
  const membership = await findActiveMembership(userId, schoolId);
  if (!membership) throw new ForbiddenError("not a member of this school");
  return membership;
}

export async function recordSchoolSwitch(input: {
  userId: string;
  fromSchoolId: string | null;
  toSchoolId: string;
}) {
  await prisma.$transaction((tx) =>
    audit(
      {
        session: { preTenant: true, userId: input.userId, schoolId: input.toSchoolId },
        action: "session.school_switch",
        resource: { type: "Session" },
        before: { activeSchoolId: input.fromSchoolId },
        after: { activeSchoolId: input.toSchoolId },
      },
      tx,
    ),
  );
}
