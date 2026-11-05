// The single authority on who may do what (role-permission matrix v1.0,
// docs/role-permission-matrix.md). Pure and synchronous: callers load the actor's relationships
// (classes taught, departments headed, linked children) and the resource's facts, then ask.
//
// Rules applied to every call, in order:
//  1. A resource in another school is always denied.
//  2. Access is role PLUS relationship (own classes, own department, linked children, own lessons).
//  3. Anything not explicitly allowed below is denied.
//
// Role matrix v1.0 is authoritative for school-scoped permissions (the school actor below, which
// this file leaves unchanged). Platform permissions (G-21–G-25) are a second actor kind,
// PlatformActor, checked by canPlatform(): resources school | platform_audit | system_admin |
// integration | support_access, plus support-mode reads of one school's content.

import { type Role, SYSTEM_GRANTABLE_ROLES } from "@/lib/roles";
import { isSupportActive } from "@/lib/support";

export type Action =
  | "read"
  | "create"
  | "update"
  | "verify"
  | "approve"
  | "export"
  | "respond"
  | "deactivate"
  | "archive"
  | "revoke"
  | "delete";

// A system administrator acting at platform level (G-22: a User flag, not a Role). `support` is the
// open support session, if any (G-21); it only counts while now < expiresAt.
export type PlatformActor = {
  kind: "platform";
  userId: string;
  role: null;
  isSystemAdmin: boolean;
  support: { sessionId: string; schoolId: string; expiresAt: Date; endedAt: Date | null } | null;
  now: Date;
};

export type Actor = {
  kind?: "school";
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
  /** Learner: their own grade. Parent: their linked children's grades. Staff: empty. */
  gradeIds: readonly string[];
};

/** Who a notice is for (NoticeAudience in the schema). */
export type NoticeAudience = "school" | "staff" | "parents" | "learners";

export type AnyActor = Actor | PlatformActor;

type InSchool = { schoolId: string };

export type SchoolResource = InSchool &
  (
    | { type: "school" }
    // invitations, role assignment, deactivation. `role`: the role being granted (platform invites).
    | { type: "user"; role?: Role }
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
    // Week 8. Recording these isn't in the signed matrix; provisional: the class's own teachers.
    // Reading them is learnerRisk's rule (the data layer checks learnerRisk.read).
    | { type: "attendance"; classId: string }
    | { type: "missedWork"; classId: string; teacherMembershipId: string }
    | {
        type: "referral";
        learnerId: string;
        classIds: readonly string[];
        departmentIds: readonly string[];
        ownerMembershipId?: string;
      }
    | { type: "consultationSlot"; staffMembershipId: string }
    | { type: "appointment"; learnerId: string; staffMembershipId: string; bookedByUserId?: string }
    // Week 9. A grade narrows a parents/learners/school notice to that grade's families.
    | { type: "notice"; audience: NoticeAudience; gradeId: string | null }
    // Provisional (not in signed matrix v1.0): consent forms are created like notices (G-05).
    | { type: "consentRequest"; gradeId: string | null }
    | { type: "consent"; learnerId: string }
    | { type: "message"; learnerId: string; staffMembershipId: string }
    | { type: "dashboard"; departmentId?: string }
    | { type: "auditLog" }
    | { type: "retentionSetting" }
  );

// Platform-level resources: no school of their own.
export type PlatformResource =
  | { type: "school"; schoolId?: undefined } // the registry: list all schools, create one
  | { type: "platform_audit" }
  | { type: "system_admin"; targetUserId?: string }
  | { type: "integration" }
  | { type: "support_access"; systemAdminId?: string };

export type Resource = SchoolResource | PlatformResource;

const STAFF: readonly Role[] = ["teacher", "hod", "principal", "admin"];
const TEACHING: readonly Role[] = ["teacher", "hod", "principal"];

const overlaps = (a: readonly string[], b: readonly string[]) => a.some((x) => b.includes(x));
const is = (actor: Actor, ...roles: Role[]) => roles.includes(actor.role);
const headsDept = (actor: Actor, departmentId: string | undefined) =>
  actor.role === "hod" && departmentId !== undefined && actor.departmentIds.includes(departmentId);

// No grade means the whole school; otherwise one of the actor's (own or linked children's) grades.
const inGrade = (actor: Actor, gradeId: string | null) =>
  gradeId === null || actor.gradeIds.includes(gradeId);

// Staff see every school-wide and staff notice; parents and learners their own audience's and
// the school's, narrowed by grade.
function noticeTargets(actor: Actor, audience: NoticeAudience, gradeId: string | null) {
  if (STAFF.includes(actor.role)) return audience === "school" || audience === "staff";
  const own = actor.role === "parent" ? "parents" : "learners";
  return (audience === "school" || audience === own) && inGrade(actor, gradeId);
}

export function can(actor: AnyActor, action: Action, resource: Resource): boolean {
  if (actor.kind === "platform") return canPlatform(actor, action, resource);
  if (!("schoolId" in resource) || resource.schoolId !== actor.schoolId) return false;
  return canInSchool(actor, action, resource as SchoolResource);
}

// ─── Platform (system administrator) ───────────────────────

// School content a system admin may READ in support mode, inside the one school of the session.
// Deliberately excluded even in support mode: missed-lesson reports (learner reporter identities,
// G-01), learner risk, consent, staff status, relief, consultations, appointments, parent-staff
// messages (private correspondence, week 9), dashboards, the school's own audit log and retention
// settings.
const SUPPORT_READABLE = new Set<SchoolResource["type"]>([
  "school",
  "user",
  "structure",
  "timetable",
  "curriculumTopic",
  "lessonRecord",
  "pacing",
  "learnerProfile",
  "referral",
  "notice",
]);

const PLATFORM_SCHOOL_ACTIONS: readonly Action[] = [
  "read",
  "create",
  "update",
  "deactivate",
  "archive",
];
const INTEGRATION_ACTIONS: readonly Action[] = ["read", "create", "update", "delete"];

function canPlatform(actor: PlatformActor, action: Action, resource: Resource): boolean {
  if (!actor.isSystemAdmin) return false;
  const support = actor.support && isSupportActive(actor.support, actor.now) ? actor.support : null;
  const leavingSupport = resource.type === "support_access" && action === "update";
  // Support mode is read-only everywhere, platform included. The only write is leaving it.
  if (support && action !== "read" && !leavingSupport) return false;

  switch (resource.type) {
    case "school":
      // The registry (no schoolId) or any one school's metadata and lifecycle.
      return PLATFORM_SCHOOL_ACTIONS.includes(action);

    case "platform_audit":
      return action === "read" || action === "export";

    case "system_admin":
      if (action === "create" || action === "read") return true;
      // G-23: never yourself, so the platform always keeps the admin doing the revoking.
      if (action === "revoke")
        return !!resource.targetUserId && resource.targetUserId !== actor.userId;
      return false;

    case "integration":
      return INTEGRATION_ACTIONS.includes(action);

    case "support_access": {
      const own = !resource.systemAdminId || resource.systemAdminId === actor.userId;
      if (action === "read") return true;
      return (action === "create" || action === "update") && own;
    }

    case "user":
      // G-24: invite staff into any school; never parent or learner.
      if (action === "create")
        return (
          !!resource.role && (SYSTEM_GRANTABLE_ROLES as readonly Role[]).includes(resource.role)
        );
      break;
  }

  // Everything else is school content: readable only in support mode, only in that school.
  return (
    action === "read" &&
    !!support &&
    "schoolId" in resource &&
    resource.schoolId === support.schoolId &&
    SUPPORT_READABLE.has(resource.type as SchoolResource["type"])
  );
}

// ─── School members (role matrix v1.0) ─────────────────────

function canInSchool(actor: Actor, action: Action, resource: SchoolResource): boolean {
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
      // Respond: the teacher, on their own pacing only.
      if (action === "respond") return TEACHING.includes(actor.role) && own;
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
        // About your own lesson (an HOD or Principal who teaches, too): count + slot only; names
        // hidden (G-01). The data layer shows these without reporters, never in the queue.
        if (TEACHING.includes(actor.role) && aboutOwnLesson) return true;
        if (actor.role === "teacher") return false;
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

    // PROVISIONAL (not in signed matrix v1.0; pending MSP): who records attendance and missed work.
    // Change these two cases when MSP confirms.
    case "attendance":
      // Take the register: anyone who teaches the class.
      if (action === "create" || action === "update") {
        return TEACHING.includes(actor.role) && actor.classIds.includes(resource.classId);
      }
      return false;

    case "missedWork":
      // Log or resolve missed work: the teacher of that class and subject.
      if (action === "create" || action === "update") {
        return (
          TEACHING.includes(actor.role) &&
          actor.classIds.includes(resource.classId) &&
          resource.teacherMembershipId === actor.membershipId
        );
      }
      return false;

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
      // Matrix: read / acknowledge "if targeted". Publishers manage (drafts, acknowledgements)
      // through create / update.
      if (action === "read") return noticeTargets(actor, resource.audience, resource.gradeId);
      if (action === "create" || action === "update") return is(actor, "principal", "admin"); // G-05
      return false;

    case "consentRequest":
      if (action === "create" || action === "update") return is(actor, "principal", "admin");
      if (action === "read") {
        return (
          is(actor, "principal", "admin") ||
          (actor.role === "parent" && inGrade(actor, resource.gradeId))
        );
      }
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
      if (action === "update") return ownStaff; // close the conversation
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
