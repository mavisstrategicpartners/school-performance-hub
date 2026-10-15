import "server-only";

import type { Role } from "@/lib/roles";

import { NotFoundError } from "./tenant";
import type { Db } from "./types";

// Known limitation #1 (docs/architecture.md): optional links to a Membership use simple foreign
// keys, so the database can't stop a cross-school reference. Every write that sets one of
//   Department.hodMembershipId, Class.registerTeacherMembershipId, ClassSubject.teacherMembershipId
// calls this first.
export async function assertSchoolMember(
  db: Db,
  schoolId: string,
  membershipId: string | null | undefined,
  allowedRoles: readonly Role[],
  label: string,
) {
  if (!membershipId) return;
  const member = await db.membership.findFirst({
    where: { id: membershipId, schoolId, status: "active" },
    select: { role: true },
  });
  if (!member) throw new NotFoundError(label);
  if (!allowedRoles.includes(member.role)) {
    throw new LinkRoleError(`${label} must be one of: ${allowedRoles.join(", ")}`);
  }
}

export class LinkRoleError extends Error {}

// Same idea for required parents, giving a clear NOT_FOUND instead of a raw FK violation.
// (The composite foreign keys would reject these anyway.)
export async function assertInSchool(
  db: Db,
  model: "grade" | "department" | "subject" | "class" | "term" | "period" | "learner",
  schoolId: string,
  id: string,
) {
  const where = { id, schoolId, archivedAt: null };
  const counts: Record<typeof model, () => Promise<number>> = {
    grade: () => db.grade.count({ where }),
    department: () => db.department.count({ where }),
    subject: () => db.subject.count({ where }),
    class: () => db.class.count({ where }),
    term: () => db.term.count({ where: { id, schoolId } }),
    period: () => db.timetablePeriod.count({ where }),
    learner: () => db.learnerProfile.count({ where }),
  };
  if (!(await counts[model]())) throw new NotFoundError(model);
}
