import "server-only";

import { type Action, type Actor, type Resource, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { prisma } from "./client";
import { ForbiddenError, tenant } from "./tenant";

type ResourceIn<T extends Resource["type"]> = Omit<Extract<Resource, { type: T }>, "schoolId">;

const unique = (values: string[]) => [...new Set(values)];

// Builds the permission actor for the signed-in member: their role plus the relationships can()
// needs. Staff: departments headed and classes taught (ClassSubject). Learner: their own profile
// and class. Parent: linked children (GuardianLink), those children's classes, and the staff who
// teach them. Anything not found stays empty, which denies rather than allows.
export async function loadActor(session: SessionContext): Promise<Actor> {
  const { schoolId, userId } = tenant(session);
  if (!session.role || !session.membershipId)
    throw new ForbiddenError("no membership in this school");
  const membershipId = session.membershipId;

  const base: Actor = {
    userId,
    schoolId,
    role: session.role,
    membershipId,
    departmentIds: [],
    classIds: [],
    ownLearnerId: null,
    linkedLearnerIds: [],
    linkedClassIds: [],
    linkedStaffMembershipIds: [],
  };

  if (session.role === "learner") {
    const own = await prisma.learnerProfile.findFirst({
      where: { schoolId, membershipId, archivedAt: null },
      select: { id: true, classId: true },
    });
    return own ? { ...base, ownLearnerId: own.id, classIds: [own.classId] } : base;
  }

  if (session.role === "parent") {
    const links = await prisma.guardianLink.findMany({
      where: { schoolId, parentMembershipId: membershipId, learner: { archivedAt: null } },
      select: { learnerId: true, learner: { select: { classId: true } } },
    });
    const linkedClassIds = unique(links.map((l) => l.learner.classId));
    const teachers = linkedClassIds.length
      ? await prisma.classSubject.findMany({
          where: {
            schoolId,
            classId: { in: linkedClassIds },
            archivedAt: null,
            teacherMembershipId: { not: null },
          },
          select: { teacherMembershipId: true },
        })
      : [];
    return {
      ...base,
      linkedLearnerIds: links.map((l) => l.learnerId),
      linkedClassIds,
      linkedStaffMembershipIds: unique(teachers.map((t) => t.teacherMembershipId!)),
    };
  }

  const [departments, teaching] = await Promise.all([
    prisma.department.findMany({
      where: { schoolId, hodMembershipId: membershipId, archivedAt: null },
      select: { id: true },
    }),
    prisma.classSubject.findMany({
      where: { schoolId, teacherMembershipId: membershipId, archivedAt: null },
      select: { classId: true },
    }),
  ]);
  return {
    ...base,
    departmentIds: departments.map((d) => d.id),
    classIds: unique(teaching.map((t) => t.classId)),
  };
}

// The facts can() needs about a learner: their class, and the departments whose subjects are
// taught in that class (so an HOD sees learners their department teaches).
export async function learnerFacts(schoolId: string, learnerId: string) {
  const learner = await prisma.learnerProfile.findFirst({
    where: { id: learnerId, schoolId },
    select: { id: true, classId: true },
  });
  if (!learner) return null;
  const subjects = await prisma.classSubject.findMany({
    where: { schoolId, classId: learner.classId, archivedAt: null },
    select: { subject: { select: { departmentId: true } } },
  });
  return {
    learnerId: learner.id,
    classIds: [learner.classId],
    departmentIds: unique(subjects.map((s) => s.subject.departmentId)),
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
