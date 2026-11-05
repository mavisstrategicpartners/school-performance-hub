import { describe, expect, it } from "vitest";

import { ROLES, type Role } from "@/lib/roles";

import {
  type Action,
  type Actor,
  type PlatformActor,
  type Resource,
  type SchoolResource,
  can,
} from "./permissions";

// Platform permissions (G-21–G-25): the system-admin actor, every school role, and support mode.
const S = "s1";
const OTHER = "s2";
const NOW = new Date("2026-10-15T10:00:00Z");
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

const sysadmin = (support: PlatformActor["support"] = null): PlatformActor => ({
  kind: "platform",
  userId: "u-sys",
  role: null,
  isSystemAdmin: true,
  support,
  now: NOW,
});
const inSupport = (schoolId = S, expiresAt = minutes(30), endedAt: Date | null = null) =>
  sysadmin({ sessionId: "sup1", schoolId, expiresAt, endedAt });

const member = (role: Role): Actor => ({
  userId: `u-${role}`,
  schoolId: S,
  role,
  membershipId: `m-${role}`,
  departmentIds: role === "hod" ? ["d1"] : [],
  classIds: ["c1"],
  ownLearnerId: role === "learner" ? "l1" : null,
  linkedLearnerIds: role === "parent" ? ["l1"] : [],
  linkedClassIds: role === "parent" ? ["c1"] : [],
  linkedStaffMembershipIds: [],
  gradeIds: [],
});

// ─── Resources ─────────────────────────────────────────────
const registry: Resource = { type: "school" };
const schoolS1: Resource = { type: "school", schoolId: S };
const platformAudit: Resource = { type: "platform_audit" };
const integration: Resource = { type: "integration" };
const supportAccess: Resource = { type: "support_access" };
const sysAdminOther: Resource = { type: "system_admin", targetUserId: "u-other-sys" };
const sysAdminSelf: Resource = { type: "system_admin", targetUserId: "u-sys" };
const invite = (role: Role, schoolId = S): Resource => ({ type: "user", schoolId, role });

// School content the brief names: denied without support, readable in support (one school).
const lessonRecord: SchoolResource = {
  schoolId: S,
  type: "lessonRecord",
  teacherMembershipId: "m-teacher",
  departmentId: "d1",
};
const pacing: SchoolResource = {
  schoolId: S,
  type: "pacing",
  teacherMembershipId: "m-teacher",
  departmentId: "d1",
};
const learner: SchoolResource = {
  schoolId: S,
  type: "learnerProfile",
  learnerId: "l1",
  classIds: ["c1"],
  departmentIds: ["d1"],
};
const referral: SchoolResource = {
  schoolId: S,
  type: "referral",
  learnerId: "l1",
  classIds: ["c1"],
  departmentIds: ["d1"],
};
const topic: SchoolResource = { schoolId: S, type: "curriculumTopic", departmentId: "d1" };
const notice: SchoolResource = { schoolId: S, type: "notice", audience: "school", gradeId: null };
const CONTENT = { lessonRecord, pacing, learner, referral, topic, notice };

const SCHOOL_WRITES: Action[] = ["create", "update", "verify", "approve", "respond", "archive"];

describe("system admin: platform resources", () => {
  const a = sysadmin();

  it.each<Action>(["read", "create", "update", "deactivate", "archive"])(
    "can %s schools (registry and one school)",
    (action) => {
      expect(can(a, action, registry)).toBe(true);
      expect(can(a, action, schoolS1)).toBe(true);
      expect(can(a, action, { type: "school", schoolId: OTHER })).toBe(true);
    },
  );

  it("can read and export the platform audit log", () => {
    expect(can(a, "read", platformAudit)).toBe(true);
    expect(can(a, "export", platformAudit)).toBe(true);
    expect(can(a, "update", platformAudit)).toBe(false);
  });

  it("can create, read and revoke other system admins", () => {
    expect(can(a, "create", { type: "system_admin" })).toBe(true);
    expect(can(a, "read", { type: "system_admin" })).toBe(true);
    expect(can(a, "revoke", sysAdminOther)).toBe(true);
  });

  it("DENIED: cannot revoke themselves (G-23)", () => {
    expect(can(a, "revoke", sysAdminSelf)).toBe(false);
    expect(can(a, "revoke", { type: "system_admin" })).toBe(false); // no target, no revoke
  });

  it.each<Action>(["read", "create", "update", "delete"])("can %s integrations", (action) => {
    expect(can(a, action, integration)).toBe(true);
  });

  it("can read support access and open/close their own session, not another admin's", () => {
    expect(can(a, "read", supportAccess)).toBe(true);
    expect(can(a, "create", { type: "support_access", systemAdminId: "u-sys" })).toBe(true);
    expect(can(a, "update", { type: "support_access", systemAdminId: "u-sys" })).toBe(true);
    expect(can(a, "update", { type: "support_access", systemAdminId: "u-other" })).toBe(false);
  });

  it.each<Role>(["admin", "principal", "hod", "teacher"])(
    "can invite a %s into any school (G-24)",
    (role) => {
      expect(can(a, "create", invite(role))).toBe(true);
      expect(can(a, "create", invite(role, OTHER))).toBe(true);
    },
  );

  it.each<Role>(["parent", "learner"])("DENIED: cannot invite a %s (G-24)", (role) => {
    expect(can(a, "create", invite(role))).toBe(false);
  });

  it("DENIED: an invite with no role is refused", () => {
    expect(can(a, "create", { type: "user", schoolId: S })).toBe(false);
  });

  it("a user without the flag gets nothing, even as a platform actor", () => {
    const notAdmin = { ...sysadmin(), isSystemAdmin: false };
    for (const r of [registry, schoolS1, platformAudit, integration, supportAccess])
      expect(can(notAdmin, "read", r)).toBe(false);
  });
});

describe("system admin: school content without support mode", () => {
  const a = sysadmin();

  it.each(Object.entries(CONTENT))("DENIED: cannot read %s", (_, resource) => {
    expect(can(a, "read", resource)).toBe(false);
  });

  it("DENIED: cannot read structure, timetable or the member roster", () => {
    expect(can(a, "read", { schoolId: S, type: "structure" })).toBe(false);
    expect(can(a, "read", { schoolId: S, type: "timetable", classId: "c1" })).toBe(false);
    expect(can(a, "read", { schoolId: S, type: "user" })).toBe(false);
  });

  it.each(SCHOOL_WRITES)("DENIED: cannot %s any school content", (action) => {
    for (const resource of Object.values(CONTENT)) expect(can(a, action, resource)).toBe(false);
  });
});

describe("system admin: support mode", () => {
  it.each(Object.entries(CONTENT))("reads %s while active, in that school", (_, resource) => {
    expect(can(inSupport(), "read", resource)).toBe(true);
  });

  it.each(Object.entries(CONTENT))("DENIED: cannot read %s in another school", (_, resource) => {
    expect(can(inSupport(OTHER), "read", resource)).toBe(false);
  });

  it.each(Object.entries(CONTENT))("DENIED: cannot read %s after expiry", (_, resource) => {
    expect(can(inSupport(S, minutes(-1)), "read", resource)).toBe(false);
    expect(can(inSupport(S, NOW), "read", resource)).toBe(false); // expiry instant: gone
  });

  it.each(Object.entries(CONTENT))("DENIED: cannot read %s once ended", (_, resource) => {
    expect(can(inSupport(S, minutes(30), minutes(-5)), "read", resource)).toBe(false);
  });

  it.each(SCHOOL_WRITES)("DENIED: cannot %s anything in the school, even in support", (action) => {
    for (const resource of Object.values(CONTENT))
      expect(can(inSupport(), action, resource)).toBe(false);
    expect(can(inSupport(), action, { schoolId: S, type: "structure" })).toBe(false);
  });

  it("DENIED: platform writes are blocked too while in support; only leaving is allowed", () => {
    const a = inSupport();
    expect(can(a, "create", registry)).toBe(false);
    expect(can(a, "deactivate", schoolS1)).toBe(false);
    expect(can(a, "create", integration)).toBe(false);
    expect(can(a, "create", invite("teacher"))).toBe(false);
    expect(can(a, "revoke", sysAdminOther)).toBe(false);
    expect(can(a, "export", platformAudit)).toBe(false);
    expect(can(a, "update", { type: "support_access", systemAdminId: "u-sys" })).toBe(true);
    expect(can(a, "read", platformAudit)).toBe(true);
  });

  it("DENIED even in support: missed-lesson reports (G-01), risk, consent, school audit log", () => {
    const a = inSupport();
    const excluded: SchoolResource[] = [
      {
        schoolId: S,
        type: "missedLessonReport",
        classId: "c1",
        departmentId: "d1",
        teacherMembershipId: "m-teacher",
      },
      { schoolId: S, type: "learnerRisk", learnerId: "l1", classIds: ["c1"], departmentIds: [] },
      { schoolId: S, type: "consent", learnerId: "l1" },
      // Parent-staff messages are private correspondence (week 9).
      { schoolId: S, type: "message", learnerId: "l1", staffMembershipId: "m-teacher" },
      { schoolId: S, type: "auditLog" },
      { schoolId: S, type: "retentionSetting" },
    ];
    for (const r of excluded) expect(can(a, "read", r), r.type).toBe(false);
  });
});

describe("every school role: platform resources (role matrix v1.0 unchanged)", () => {
  it.each(ROLES)(
    "%s cannot touch the registry, platform audit, admins, register or support",
    (role) => {
      const a = member(role);
      for (const action of [
        "read",
        "create",
        "update",
        "deactivate",
        "archive",
        "export",
      ] as Action[]) {
        expect(can(a, action, registry)).toBe(false);
        expect(can(a, action, platformAudit)).toBe(false);
        expect(can(a, action, integration)).toBe(false);
        expect(can(a, action, supportAccess)).toBe(false);
        expect(can(a, action, { type: "system_admin" })).toBe(false);
      }
      expect(can(a, "revoke", sysAdminOther)).toBe(false);
    },
  );

  it.each(ROLES)("DENIED: %s cannot create, deactivate or archive a school", (role) => {
    for (const action of ["create", "deactivate", "archive"] as Action[])
      expect(can(member(role), action, schoolS1)).toBe(false);
  });

  it("DENIED: School Admin cannot read the platform audit log or create schools", () => {
    const admin = member("admin");
    expect(can(admin, "read", platformAudit)).toBe(false);
    expect(can(admin, "create", registry)).toBe(false);
    expect(can(admin, "create", schoolS1)).toBe(false);
  });

  it("DENIED: School Admin of School A cannot read or update School B", () => {
    const admin = member("admin");
    expect(can(admin, "read", { type: "school", schoolId: OTHER })).toBe(false);
    expect(can(admin, "update", { type: "school", schoolId: OTHER })).toBe(false);
    expect(can(admin, "deactivate", { type: "school", schoolId: OTHER })).toBe(false);
  });

  it("unchanged: School Admin still reads and updates their own school's settings", () => {
    expect(can(member("admin"), "read", schoolS1)).toBe(true);
    expect(can(member("admin"), "update", schoolS1)).toBe(true);
    expect(can(member("principal"), "read", schoolS1)).toBe(true);
  });

  it("unchanged: School Admin has no performance reads (G-19)", () => {
    const admin = member("admin");
    expect(can(admin, "read", lessonRecord)).toBe(false);
    expect(can(admin, "read", pacing)).toBe(false);
  });
});
