import "server-only";

import { type Action, type Actor, type Resource, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { prisma } from "./client";
import { ForbiddenError, tenant } from "./tenant";

type ResourceIn<T extends Resource["type"]> = Omit<Extract<Resource, { type: T }>, "schoolId">;

// Builds the permission actor for the signed-in member: their role plus the relationships can()
// needs. Learner/parent links (GuardianLink, enrolment) arrive in week 3; until then those lists
// are empty, which denies rather than allows.
export async function loadActor(session: SessionContext): Promise<Actor> {
  const { schoolId, userId } = tenant(session);
  if (!session.role || !session.membershipId)
    throw new ForbiddenError("no membership in this school");

  const [departments, teaching] = await Promise.all([
    prisma.department.findMany({
      where: { schoolId, hodMembershipId: session.membershipId, archivedAt: null },
      select: { id: true },
    }),
    prisma.classSubject.findMany({
      where: { schoolId, teacherMembershipId: session.membershipId, archivedAt: null },
      select: { classId: true },
    }),
  ]);

  return {
    userId,
    schoolId,
    role: session.role,
    membershipId: session.membershipId,
    departmentIds: departments.map((d) => d.id),
    classIds: [...new Set(teaching.map((t) => t.classId))],
    ownLearnerId: null,
    linkedLearnerIds: [],
    linkedClassIds: [],
    linkedStaffMembershipIds: [],
  };
}

// Throws unless the signed-in member may do `action` on `resource` in their active school.
// The resource's schoolId is always the session's school; callers cannot supply another.
export async function authorize<T extends Resource["type"]>(
  session: SessionContext,
  action: Action,
  resource: { type: T } & ResourceIn<T>,
): Promise<Actor> {
  const actor = await loadActor(session);
  if (!can(actor, action, { ...resource, schoolId: actor.schoolId } as Resource)) {
    throw new ForbiddenError(`${action} ${resource.type}`);
  }
  return actor;
}
