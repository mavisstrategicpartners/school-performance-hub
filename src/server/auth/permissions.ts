// The single authority on who may do what (role-permission matrix v1.0,
// docs/role-permission-matrix.md). Pure and synchronous: callers load the actor's relationships
// (classes taught, departments headed, linked children) and the resource's facts, then ask.
//
// Rules applied to every call, in order:
//  1. A resource in another school is always denied.
//  2. Access is role PLUS relationship (own classes, own department, linked children, own lessons).
//  3. Anything not explicitly allowed below is denied.

import type { Role } from "@/lib/roles";

export type Action = "read" | "create" | "update" | "verify" | "approve" | "export" | "respond";

export type Actor = {
  userId: string;
  schoolId: string;
  role: Role;
  membershipId: string;
  /** HOD: departments this member heads. */
  departmentIds: readonly string[];
  /** Teacher/HOD/Principal: classes they teach. Learner: their own class(es). */
  classIds: readonly string[];
  /** Learner: their own learner id. */
  ownLearnerId: string | null;
  /** Parent: their linked children (GuardianLink, week 3). */
  linkedLearnerIds: readonly string[];
  /** Parent: classes of their linked children. */
  linkedClassIds: readonly string[];
  /** Parent: staff who teach their linked children. */
  linkedStaffMembershipIds: readonly string[];
};

type InSchool = { schoolId: string };

export type Resource = InSchool &
  (
    | { type: "school" }
    | { type: "user" } // invitations, role assignment, deactivation
    | { type: "structure" } // grades, classes, subjects, departments, terms, class-subject links
    | { type: "timetable"; classId?: string }
    | { type: "curriculumTopic"; departmentId: string }
    | {
        type: "lessonRecord";
        teacherMembershipId: string;
        departmentId: string;
        reliefMembershipId?: string;
      }
    | { type: "pacing"; teacherMembershipId: string; departmentId: string }
    | { type: "staffStatus"; membershipId: string; departmentIds: readonly string[] }
    | { type: "relief"; departmentId: string }
    | {
        type: "missedLessonReport";
        classId: string;
        departmentId: string;
        teacherMembershipId: string;
        reporterUserId?: string;
      }
    | {
        type: "learnerProfile";
        learnerId: string;
        classIds: readonly string[];
        departmentIds: readonly string[];
      }
    | {
        type: "learnerRisk";
        learnerId: string;
        classIds: readonly string[];
        departmentIds: readonly string[];
      }
    | {
        type: "referral";
        learnerId: string;
        classIds: readonly string[];
        departmentIds: readonly string[];
        ownerMembershipId?: string;
      }
    | { type: "consultationSlot"; staffMembershipId: string }
    | { type: "appointment"; learnerId: string; staffMembershipId: string; bookedByUserId?: string }
    | { type: "notice" }
    | { type: "consent"; learnerId: string }
    | { type: "message"; learnerId: string; staffMembershipId: string }
    | { type: "dashboard"; departmentId?: string }
    | { type: "auditLog" }
    | { type: "retentionSetting" }
  );

const STAFF: readonly Role[] = ["teacher", "hod", "principal", "admin"];
const TEACHING: readonly Role[] = ["teacher", "hod", "principal"];

const overlaps = (a: readonly string[], b: readonly string[]) => a.some((x) => b.includes(x));
const is = (actor: Actor, ...roles: Role[]) => roles.includes(actor.role);
const headsDept = (actor: Actor, departmentId: string | undefined) =>
  actor.role === "hod" && departmentId !== undefined && actor.departmentIds.includes(departmentId);

export function can(actor: Actor, action: Action, resource: Resource): boolean {
  if (resource.schoolId !== actor.schoolId) return false;

  switch (resource.type) {
    case "school":
      if (action === "read") return is(actor, "principal", "admin");
      if (action === "update") return is(actor, "admin");
      return false;

    case "user":
      if (action === "read") return is(actor, "principal", "admin");
      if (action === "create" || action === "update") return is(actor, "admin");
      return false;

    case "structure":
      if (action === "read") return STAFF.includes(actor.role);
      if (action === "create" || action === "update") return is(actor, "admin");
      return false;

    case "timetable":
      if (action === "update") return is(actor, "admin");
      if (action !== "read") return false;
      if (STAFF.includes(actor.role)) return true;
      if (actor.role === "learner")
        return !!resource.classId && actor.classIds.includes(resource.classId);
      if (actor.role === "parent")
        return !!resource.classId && actor.linkedClassIds.includes(resource.classId);
      return false;

    case "curriculumTopic":
      if (action === "read") return STAFF.includes(actor.role);
      if (action === "create" || action === "update") {
        return is(actor, "admin") || headsDept(actor, resource.departmentId);
      }
      return false;

    case "lessonRecord": {
      const ownLesson =
        resource.teacherMembershipId === actor.membershipId ||
        resource.reliefMembershipId === actor.membershipId;
      if (action === "update") return TEACHING.includes(actor.role) && ownLesson;
      if (action === "read") {
        return (
          (TEACHING.includes(actor.role) && ownLesson) ||
          headsDept(actor, resource.departmentId) ||
          is(actor, "principal")
        );
      }
      return false;
    }

    case "pacing": {
      const own = resource.teacherMembershipId === actor.membershipId;
      if (action === "read") {
        return (
          (TEACHING.includes(actor.role) && own) ||
          headsDept(actor, resource.departmentId) ||
          is(actor, "principal")
        );
      }
      // Comment / acknowledge: HOD for their department, Principal anywhere; never on your own pacing.
      if (action === "approve")
        return !own && (headsDept(actor, resource.departmentId) || is(actor, "principal"));
      return false;
    }

    case "staffStatus":
      if (action === "create" || action === "update") return is(actor, "principal", "admin");
      if (action === "read") {
        return (
          is(actor, "principal", "admin") ||
          (actor.role === "hod" && overlaps(actor.departmentIds, resource.departmentIds)) ||
          (STAFF.includes(actor.role) && resource.membershipId === actor.membershipId)
        );
      }
      return false;

    case "relief":
      if (action === "create")
        return is(actor, "principal") || headsDept(actor, resource.departmentId);
      if (action === "approve") return is(actor, "admin"); // Admin confirms, never initiates
      if (action === "read")
        return is(actor, "principal", "admin") || headsDept(actor, resource.departmentId);
      return false;

    case "missedLessonReport": {
      const aboutOwnLesson = resource.teacherMembershipId === actor.membershipId;
      if (action === "create")
        return actor.role === "learner" && actor.classIds.includes(resource.classId);
      if (action === "read") {
        if (actor.role === "learner") return resource.reporterUserId === actor.userId;
        if (actor.role === "teacher") return aboutOwnLesson; // count + slot only; names hidden (G-01)
        return headsDept(actor, resource.departmentId) || is(actor, "principal");
      }
      if (action === "respond") return TEACHING.includes(actor.role) && aboutOwnLesson;
      // The only path that changes a lesson record. Nobody verifies reports about their own lessons.
      if (action === "verify") {
        return (
          !aboutOwnLesson && (headsDept(actor, resource.departmentId) || is(actor, "principal"))
        );
      }
      return false;
    }

    case "learnerProfile":
      if (action !== "read") return false;
      if (actor.role === "learner") return actor.ownLearnerId === resource.learnerId;
      if (actor.role === "parent") return actor.linkedLearnerIds.includes(resource.learnerId);
      if (actor.role === "teacher") return overlaps(actor.classIds, resource.classIds);
      if (actor.role === "hod") return overlaps(actor.departmentIds, resource.departmentIds);
      return is(actor, "principal");

    case "learnerRisk":
      if (action !== "read") return false;
      if (actor.role === "teacher") return overlaps(actor.classIds, resource.classIds);
      if (actor.role === "hod") return overlaps(actor.departmentIds, resource.departmentIds);
      return is(actor, "principal");

    case "referral": {
      const owner =
        !!resource.ownerMembershipId && resource.ownerMembershipId === actor.membershipId;
      if (action === "create") {
        if (actor.role === "teacher") return overlaps(actor.classIds, resource.classIds);
        if (actor.role === "hod") return overlaps(actor.departmentIds, resource.departmentIds);
        return is(actor, "principal");
      }
      if (action === "update" || action === "approve") {
        return (TEACHING.includes(actor.role) && owner) || is(actor, "principal");
      }
      if (action === "read") {
        if (actor.role === "parent") return actor.linkedLearnerIds.includes(resource.learnerId); // outcome only
        return (
          (TEACHING.includes(actor.role) && owner) ||
          (actor.role === "hod" && overlaps(actor.departmentIds, resource.departmentIds)) ||
          is(actor, "principal")
        );
      }
      return false;
    }

    case "consultationSlot": {
      const own = resource.staffMembershipId === actor.membershipId;
      if (action === "create" || action === "update") return TEACHING.includes(actor.role) && own;
      if (action === "read") {
        return (
          (TEACHING.includes(actor.role) && own) ||
          is(actor, "principal") ||
          (actor.role === "parent" &&
            actor.linkedStaffMembershipIds.includes(resource.staffMembershipId))
        );
      }
      return false;
    }

    case "appointment": {
      const ownStaff =
        TEACHING.includes(actor.role) && resource.staffMembershipId === actor.membershipId;
      const parentLinked =
        actor.role === "parent" &&
        actor.linkedLearnerIds.includes(resource.learnerId) &&
        actor.linkedStaffMembershipIds.includes(resource.staffMembershipId);
      if (action === "create") return parentLinked;
      if (action === "update")
        return ownStaff || (parentLinked && resource.bookedByUserId === actor.userId);
      if (action === "approve") return ownStaff; // staff confirm
      if (action === "read") return ownStaff || parentLinked || is(actor, "principal");
      return false;
    }

    case "notice":
      if (action === "read") return true;
      if (action === "create" || action === "update") return is(actor, "principal", "admin"); // G-05
      return false;

    case "consent":
      if (action === "create" || action === "update") {
        return actor.role === "parent" && actor.linkedLearnerIds.includes(resource.learnerId);
      }
      if (action === "read") {
        return (
          is(actor, "principal", "admin") ||
          (actor.role === "parent" && actor.linkedLearnerIds.includes(resource.learnerId))
        );
      }
      return false;

    case "message": {
      const ownStaff =
        TEACHING.includes(actor.role) && resource.staffMembershipId === actor.membershipId;
      const parentLinked =
        actor.role === "parent" &&
        actor.linkedLearnerIds.includes(resource.learnerId) &&
        actor.linkedStaffMembershipIds.includes(resource.staffMembershipId);
      if (action === "create" || action === "read") return ownStaff || parentLinked;
      return false;
    }

    case "dashboard":
      if (action === "read" || action === "export") {
        return is(actor, "principal") || headsDept(actor, resource.departmentId);
      }
      return false;

    case "auditLog":
      return action === "read" && is(actor, "principal", "admin");

    case "retentionSetting":
      if (action === "read") return is(actor, "principal", "admin");
      if (action === "update") return is(actor, "admin"); // two-step: Admin edits…
      if (action === "approve") return is(actor, "principal"); // …Principal approves (G-04)
      return false;
  }
}
