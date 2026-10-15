import "server-only";

import { audit } from "@/server/audit";

import { prisma } from "./client";
import { findActiveMembership } from "./membership";
import { ForbiddenError } from "./tenant";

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
