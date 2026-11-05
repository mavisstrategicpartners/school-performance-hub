import "server-only";

import {
  type Action,
  type Actor,
  type AnyActor,
  type PlatformActor,
  type PlatformResource,
  type SchoolResource,
  can,
} from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { prisma } from "./client";
import { ForbiddenError, NotSignedInError, assertNotInSupport, tenant } from "./tenant";

type ResourceIn<T extends SchoolResource["type"]> = Omit<
  Extract<SchoolResource, { type: T }>,
  "schoolId"
>;

const unique = (values: string[]) => [...new Set(values)];

// The platform actor for a signed-in system admin (G-22). Support access comes from the session,
// which getSessionContext() resolved from SupportAccessSession on this request.
export function loadPlatformActor(session: SessionContext | null | undefined): PlatformActor {
  if (!session?.user) throw new NotSignedInError();
  if (!session.user.isSystemAdmin) throw new ForbiddenError("system administrators only");
  return {
    kind: "platform",
    userId: session.user.id,
    role: null,
    isSystemAdmin: true,
    support: session.support
      ? {
          sessionId: session.support.sessionId,
          schoolId: session.support.schoolId,
          expiresAt: session.support.expiresAt,
          endedAt: null,
        }
      : null,
    now: new Date(),
  };
}

// First line of every platform function in src/server/db/: signed in, a system admin, and allowed.
export function authorizePlatform(
  session: SessionContext | null | undefined,
  action: Action,
  resource: PlatformResource | SchoolResource,
): PlatformActor {
  const actor = loadPlatformActor(session);
  if (action !== "read" && !(resource.type === "support_access" && action === "update")) {
    assertNotInSupport(session);
  }
  if (!can(actor, action, resource)) throw new ForbiddenError(`${action} ${resource.type}`);
  return actor;
}

// Builds the permission actor for the signed-in member: their role plus the relationships can()
// needs. Staff: departments headed and classes taught (ClassSubject). Learner: their own profile
// and class (and grade). Parent: linked children (GuardianLink), those children's classes and
// grades, and the staff who teach them. Anything not found stays empty, which denies rather than allows.
// A system admin in support mode has no membership: they get the platform actor, which can() lets
// read (only read) that one school's content.
export async function loadActor(session: SessionContext): Promise<AnyActor> {
  const { schoolId, userId } = tenant(session);
  if (session.support) return loadPlatformActor(session);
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
    gradeIds: [],
  };

  if (session.role === "learner") {
    const own = await prisma.learnerProfile.findFirst({
      where: { schoolId, membershipId, archivedAt: null },
      select: { id: true, classId: true, class: { select: { gradeId: true } } },
    });
    return own
      ? { ...base, ownLearnerId: own.id, classIds: [own.classId], gradeIds: [own.class.gradeId] }
      : base;
  }

  if (session.role === "parent") {
    const links = await prisma.guardianLink.findMany({
      where: { schoolId, parentMembershipId: membershipId, learner: { archivedAt: null } },
      select: {
        learnerId: true,
        learner: { select: { classId: true, class: { select: { gradeId: true } } } },
      },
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
      gradeIds: unique(links.map((l) => l.learner.class.gradeId)),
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
// Support mode is read-only: any other action is refused with a clear error before can() runs.
export async function authorize<T extends SchoolResource["type"]>(
  session: SessionContext,
  action: Action,
  resource: { type: T } & ResourceIn<T>,
): Promise<AnyActor> {
  const { schoolId } = tenant(session);
  if (action !== "read") assertNotInSupport(session);
  const actor = await loadActor(session);
  if (!can(actor, action, { ...resource, schoolId } as SchoolResource)) {
    throw new ForbiddenError(`${action} ${resource.type}`);
  }
  return actor;
}

export type { Actor };
