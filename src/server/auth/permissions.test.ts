import { describe, expect, it } from "vitest";

import { ROLES, type Role } from "@/lib/roles";

import { type Action, type Actor, type Resource, can } from "./permissions";

// Fictional fixture school "s1": department d1 (headed by the HOD), class c1 (taught by the
// teacher, attended by learner l1, whose parent is linked), class c2 (taught by the HOD).
const S = "s1";
const OTHER = "s2";

const base = {
  schoolId: S,
  departmentIds: [],
  classIds: [],
  ownLearnerId: null,
  linkedLearnerIds: [],
  linkedClassIds: [],
  linkedStaffMembershipIds: [],
  gradeIds: [],
};

const actors: Record<Role, Actor> = {
  learner: {
    ...base,
    userId: "u-learner",
    role: "learner",
    membershipId: "m-learner",
    classIds: ["c1"],
    ownLearnerId: "l1",
    gradeIds: ["g1"],
  },
  parent: {
    ...base,
    userId: "u-parent",
    role: "parent",
    membershipId: "m-parent",
    linkedLearnerIds: ["l1"],
    linkedClassIds: ["c1"],
    linkedStaffMembershipIds: ["m-teacher"],
    gradeIds: ["g1"],
  },
  teacher: {
    ...base,
    userId: "u-teacher",
    role: "teacher",
    membershipId: "m-teacher",
    classIds: ["c1"],
  },
  hod: {
    ...base,
    userId: "u-hod",
    role: "hod",
    membershipId: "m-hod",
    departmentIds: ["d1"],
    classIds: ["c2"],
  },
  principal: { ...base, userId: "u-principal", role: "principal", membershipId: "m-principal" },
  admin: { ...base, userId: "u-admin", role: "admin", membershipId: "m-admin" },
};

// Resources (all in school s1 unless noted)
const r = {
  school: { schoolId: S, type: "school" },
  user: { schoolId: S, type: "user" },
  structure: { schoolId: S, type: "structure" },
  timetableC1: { schoolId: S, type: "timetable", classId: "c1" },
  timetableC9: { schoolId: S, type: "timetable", classId: "c9" },
  topicD1: { schoolId: S, type: "curriculumTopic", departmentId: "d1" },
  topicD2: { schoolId: S, type: "curriculumTopic", departmentId: "d2" },
  lessonTeacher: {
    schoolId: S,
    type: "lessonRecord",
    teacherMembershipId: "m-teacher",
    departmentId: "d1",
  },
  lessonD2: {
    schoolId: S,
    type: "lessonRecord",
    teacherMembershipId: "m-other",
    departmentId: "d2",
  },
  lessonReliefTeacher: {
    schoolId: S,
    type: "lessonRecord",
    teacherMembershipId: "m-other",
    departmentId: "d2",
    reliefMembershipId: "m-teacher",
  },
  pacingTeacher: {
    schoolId: S,
    type: "pacing",
    teacherMembershipId: "m-teacher",
    departmentId: "d1",
  },
  pacingHod: { schoolId: S, type: "pacing", teacherMembershipId: "m-hod", departmentId: "d1" },
  pacingD2: { schoolId: S, type: "pacing", teacherMembershipId: "m-other", departmentId: "d2" },
  statusTeacher: {
    schoolId: S,
    type: "staffStatus",
    membershipId: "m-teacher",
    departmentIds: ["d1"],
  },
  statusD2: { schoolId: S, type: "staffStatus", membershipId: "m-other", departmentIds: ["d2"] },
  reliefD1: { schoolId: S, type: "relief", departmentId: "d1" },
  reliefD2: { schoolId: S, type: "relief", departmentId: "d2" },
  reportTeacher: {
    schoolId: S,
    type: "missedLessonReport",
    classId: "c1",
    departmentId: "d1",
    teacherMembershipId: "m-teacher",
    reporterUserId: "u-learner",
  },
  reportAboutHod: {
    schoolId: S,
    type: "missedLessonReport",
    classId: "c2",
    departmentId: "d1",
    teacherMembershipId: "m-hod",
  },
  reportD2: {
    schoolId: S,
    type: "missedLessonReport",
    classId: "c3",
    departmentId: "d2",
    teacherMembershipId: "m-other",
  },
  reportOtherClass: {
    schoolId: S,
    type: "missedLessonReport",
    classId: "c9",
    departmentId: "d1",
    teacherMembershipId: "m-teacher",
    reporterUserId: "u-someone",
  },
  profileL1: {
    schoolId: S,
    type: "learnerProfile",
    learnerId: "l1",
    classIds: ["c1"],
    departmentIds: ["d1"],
  },
  profileL2: {
    schoolId: S,
    type: "learnerProfile",
    learnerId: "l2",
    classIds: ["c9"],
    departmentIds: ["d2"],
  },
  riskL1: {
    schoolId: S,
    type: "learnerRisk",
    learnerId: "l1",
    classIds: ["c1"],
    departmentIds: ["d1"],
  },
  riskL2: {
    schoolId: S,
    type: "learnerRisk",
    learnerId: "l2",
    classIds: ["c9"],
    departmentIds: ["d2"],
  },
  attendanceC1: { schoolId: S, type: "attendance", classId: "c1" },
  attendanceC9: { schoolId: S, type: "attendance", classId: "c9" },
  missedWorkC1Teacher: {
    schoolId: S,
    type: "missedWork",
    classId: "c1",
    teacherMembershipId: "m-teacher",
  },
  missedWorkC1Other: {
    schoolId: S,
    type: "missedWork",
    classId: "c1",
    teacherMembershipId: "m-other",
  },
  referralL1OwnedByTeacher: {
    schoolId: S,
    type: "referral",
    learnerId: "l1",
    classIds: ["c1"],
    departmentIds: ["d1"],
    ownerMembershipId: "m-teacher",
  },
  referralL2: {
    schoolId: S,
    type: "referral",
    learnerId: "l2",
    classIds: ["c9"],
    departmentIds: ["d2"],
    ownerMembershipId: "m-other",
  },
  slotTeacher: { schoolId: S, type: "consultationSlot", staffMembershipId: "m-teacher" },
  slotOther: { schoolId: S, type: "consultationSlot", staffMembershipId: "m-other" },
  apptL1Teacher: {
    schoolId: S,
    type: "appointment",
    learnerId: "l1",
    staffMembershipId: "m-teacher",
    bookedByUserId: "u-parent",
  },
  apptL2: { schoolId: S, type: "appointment", learnerId: "l2", staffMembershipId: "m-teacher" },
  notice: { schoolId: S, type: "notice", audience: "school", gradeId: null },
  noticeStaff: { schoolId: S, type: "notice", audience: "staff", gradeId: null },
  noticeParentsG1: { schoolId: S, type: "notice", audience: "parents", gradeId: "g1" },
  noticeParentsG2: { schoolId: S, type: "notice", audience: "parents", gradeId: "g2" },
  noticeLearners: { schoolId: S, type: "notice", audience: "learners", gradeId: null },
  noticeSchoolG2: { schoolId: S, type: "notice", audience: "school", gradeId: "g2" },
  consentRequestAll: { schoolId: S, type: "consentRequest", gradeId: null },
  consentRequestG2: { schoolId: S, type: "consentRequest", gradeId: "g2" },
  consentL1: { schoolId: S, type: "consent", learnerId: "l1" },
  consentL2: { schoolId: S, type: "consent", learnerId: "l2" },
  messageL1Teacher: {
    schoolId: S,
    type: "message",
    learnerId: "l1",
    staffMembershipId: "m-teacher",
  },
  messageL2: { schoolId: S, type: "message", learnerId: "l2", staffMembershipId: "m-other" },
  dashboardSchool: { schoolId: S, type: "dashboard" },
  dashboardD1: { schoolId: S, type: "dashboard", departmentId: "d1" },
  dashboardD2: { schoolId: S, type: "dashboard", departmentId: "d2" },
  auditLog: { schoolId: S, type: "auditLog" },
  retention: { schoolId: S, type: "retentionSetting" },
} satisfies Record<string, Resource>;

type Case = [Role, Action, keyof typeof r, boolean];

// prettier-ignore
const cases: Case[] = [
  // ── School settings & users ──
  ["admin", "update", "school", true], ["principal", "read", "school", true], ["principal", "update", "school", false],
  ["teacher", "read", "school", false], ["admin", "create", "user", true], ["admin", "update", "user", true],
  ["principal", "read", "user", true], ["principal", "create", "user", false], ["hod", "create", "user", false],
  ["teacher", "create", "user", false], ["parent", "read", "user", false], ["learner", "read", "user", false],
  // ── Structure & timetable ──
  ["admin", "create", "structure", true], ["admin", "update", "structure", true], ["principal", "create", "structure", false],
  ["hod", "update", "structure", false], ["teacher", "read", "structure", true], ["parent", "read", "structure", false],
  ["learner", "read", "structure", false], ["admin", "update", "timetableC1", true], ["principal", "update", "timetableC1", false],
  ["learner", "read", "timetableC1", true], ["learner", "read", "timetableC9", false], ["parent", "read", "timetableC1", true],
  ["parent", "read", "timetableC9", false], ["teacher", "read", "timetableC9", true],
  // ── Curriculum topics ──
  ["admin", "create", "topicD2", true], ["hod", "create", "topicD1", true], ["hod", "update", "topicD1", true],
  ["hod", "create", "topicD2", false], ["teacher", "create", "topicD1", false], ["principal", "create", "topicD1", false],
  ["teacher", "read", "topicD1", true], ["learner", "read", "topicD1", false],
  // ── Lesson records ──
  ["teacher", "update", "lessonTeacher", true], ["teacher", "update", "lessonD2", false], ["teacher", "update", "lessonReliefTeacher", true],
  ["hod", "update", "lessonTeacher", false], ["principal", "update", "lessonTeacher", false], ["admin", "update", "lessonTeacher", false],
  ["hod", "read", "lessonTeacher", true], ["hod", "read", "lessonD2", false], ["principal", "read", "lessonD2", true],
  ["admin", "read", "lessonTeacher", false], ["learner", "read", "lessonTeacher", false],
  // ── Pacing (comment / acknowledge = approve) ──
  ["teacher", "read", "pacingTeacher", true], ["teacher", "approve", "pacingTeacher", false], ["hod", "approve", "pacingTeacher", true],
  ["hod", "approve", "pacingD2", false], ["hod", "read", "pacingD2", false], ["hod", "approve", "pacingHod", false],
  ["principal", "approve", "pacingHod", true], ["principal", "approve", "pacingD2", true], ["admin", "approve", "pacingTeacher", false],
  ["admin", "read", "pacingTeacher", false], ["teacher", "respond", "pacingTeacher", true], ["teacher", "respond", "pacingD2", false],
  ["hod", "respond", "pacingHod", true], ["hod", "respond", "pacingTeacher", false], ["admin", "respond", "pacingTeacher", false],
  // ── Staff status & relief ──
  ["admin", "create", "statusTeacher", true], ["principal", "update", "statusTeacher", true], ["teacher", "update", "statusTeacher", false],
  ["hod", "create", "statusTeacher", false], ["teacher", "read", "statusTeacher", true], ["teacher", "read", "statusD2", false],
  ["hod", "read", "statusTeacher", true], ["hod", "read", "statusD2", false], ["hod", "create", "reliefD1", true],
  ["hod", "create", "reliefD2", false], ["principal", "create", "reliefD2", true], ["admin", "create", "reliefD1", false],
  ["admin", "approve", "reliefD1", true], ["principal", "approve", "reliefD1", false], ["teacher", "create", "reliefD1", false],
  // ── Missed-lesson reports ──
  ["learner", "create", "reportTeacher", true], ["learner", "create", "reportOtherClass", false], ["teacher", "create", "reportTeacher", false],
  ["learner", "read", "reportTeacher", true], ["learner", "read", "reportOtherClass", false], ["learner", "verify", "reportTeacher", false],
  ["teacher", "read", "reportTeacher", true], ["teacher", "read", "reportD2", false], ["teacher", "respond", "reportTeacher", true],
  ["teacher", "respond", "reportD2", false], ["teacher", "verify", "reportTeacher", false], ["hod", "verify", "reportTeacher", true],
  ["hod", "verify", "reportD2", false], ["hod", "verify", "reportAboutHod", false], ["hod", "respond", "reportAboutHod", true],
  ["principal", "verify", "reportAboutHod", true], ["principal", "verify", "reportD2", true], ["admin", "verify", "reportTeacher", false],
  ["admin", "read", "reportTeacher", false], ["parent", "read", "reportTeacher", false],
  // ── Learner profile & risk ──
  ["parent", "read", "profileL1", true], ["parent", "read", "profileL2", false], ["learner", "read", "profileL1", true],
  ["learner", "read", "profileL2", false], ["teacher", "read", "profileL1", true], ["teacher", "read", "profileL2", false],
  ["hod", "read", "profileL2", false], ["admin", "read", "profileL1", false], ["teacher", "read", "riskL1", true],
  ["teacher", "read", "riskL2", false], ["hod", "read", "riskL1", true], ["hod", "read", "riskL2", false],
  ["principal", "read", "riskL2", true], ["admin", "read", "riskL1", false], ["parent", "read", "riskL1", false],
  ["learner", "read", "riskL1", false],
  // ── Attendance & missed work (week 8, provisional: the class's own teachers) ──
  ["teacher", "create", "attendanceC1", true], ["teacher", "update", "attendanceC1", true], ["teacher", "create", "attendanceC9", false],
  ["hod", "create", "attendanceC1", false], ["principal", "create", "attendanceC1", false], ["admin", "create", "attendanceC1", false],
  ["learner", "create", "attendanceC1", false], ["parent", "create", "attendanceC1", false], ["teacher", "read", "attendanceC1", false],
  ["teacher", "create", "missedWorkC1Teacher", true], ["teacher", "update", "missedWorkC1Teacher", true], ["teacher", "create", "missedWorkC1Other", false],
  ["hod", "create", "missedWorkC1Teacher", false], ["admin", "create", "missedWorkC1Teacher", false],
  // ── Referrals ──
  ["teacher", "create", "referralL1OwnedByTeacher", true], ["teacher", "create", "referralL2", false], ["hod", "create", "referralL2", false],
  ["principal", "create", "referralL2", true], ["teacher", "update", "referralL1OwnedByTeacher", true], ["teacher", "approve", "referralL1OwnedByTeacher", true],
  ["teacher", "update", "referralL2", false], ["hod", "approve", "referralL1OwnedByTeacher", false], ["principal", "approve", "referralL2", true],
  ["admin", "read", "referralL1OwnedByTeacher", false], ["parent", "read", "referralL1OwnedByTeacher", true], ["parent", "read", "referralL2", false],
  ["parent", "update", "referralL1OwnedByTeacher", false],
  // ── Consultation slots & appointments ──
  ["teacher", "create", "slotTeacher", true], ["teacher", "create", "slotOther", false], ["admin", "create", "slotTeacher", false],
  ["parent", "read", "slotTeacher", true], ["parent", "read", "slotOther", false], ["parent", "create", "apptL1Teacher", true],
  ["parent", "create", "apptL2", false], ["parent", "update", "apptL1Teacher", true], ["parent", "approve", "apptL1Teacher", false],
  ["teacher", "approve", "apptL1Teacher", true], ["hod", "approve", "apptL1Teacher", false], ["learner", "create", "apptL1Teacher", false],
  // ── Notices, consent, messages ──
  ["principal", "create", "notice", true], ["admin", "create", "notice", true], ["hod", "create", "notice", false],
  ["teacher", "create", "notice", false], ["parent", "read", "notice", true], ["learner", "read", "notice", true],
  ["parent", "create", "consentL1", true], ["parent", "create", "consentL2", false], ["admin", "read", "consentL1", true],
  ["teacher", "read", "consentL1", false], ["parent", "create", "messageL1Teacher", true], ["parent", "create", "messageL2", false],
  ["teacher", "read", "messageL1Teacher", true], ["teacher", "read", "messageL2", false], ["learner", "create", "messageL1Teacher", false],
  // ── Week 9: notices "if targeted", consent requests, closing a conversation ──
  ["teacher", "read", "noticeStaff", true], ["admin", "read", "noticeStaff", true], ["parent", "read", "noticeStaff", false],
  ["learner", "read", "noticeStaff", false], ["parent", "read", "noticeParentsG1", true], ["parent", "read", "noticeParentsG2", false],
  ["learner", "read", "noticeParentsG1", false], ["teacher", "read", "noticeParentsG1", false], ["learner", "read", "noticeLearners", true],
  ["parent", "read", "noticeLearners", false], ["parent", "read", "noticeSchoolG2", false], ["teacher", "read", "noticeSchoolG2", true],
  ["principal", "update", "noticeParentsG2", true], ["admin", "update", "noticeParentsG2", true], ["hod", "update", "notice", false],
  ["principal", "create", "consentRequestAll", true], ["admin", "create", "consentRequestAll", true], ["teacher", "create", "consentRequestAll", false],
  ["parent", "create", "consentRequestAll", false], ["parent", "read", "consentRequestAll", true], ["parent", "read", "consentRequestG2", false],
  ["principal", "read", "consentRequestG2", true], ["teacher", "read", "consentRequestAll", false], ["learner", "read", "consentRequestAll", false],
  ["parent", "update", "consentL1", true], ["principal", "read", "consentL1", true], ["principal", "create", "consentL1", false],
  ["teacher", "update", "messageL1Teacher", true], ["parent", "update", "messageL1Teacher", false], ["principal", "read", "messageL1Teacher", false],
  ["admin", "read", "messageL1Teacher", false], ["admin", "create", "apptL1Teacher", false], ["principal", "read", "apptL1Teacher", true],
  // ── Leadership dashboard & exports ──
  ["principal", "read", "dashboardSchool", true], ["principal", "export", "dashboardSchool", true], ["hod", "read", "dashboardD1", true],
  ["hod", "export", "dashboardD1", true], ["hod", "export", "dashboardD2", false], ["hod", "read", "dashboardSchool", false],
  ["teacher", "read", "dashboardSchool", false], ["admin", "export", "dashboardSchool", false],
  // ── Governance ──
  ["admin", "read", "auditLog", true], ["principal", "read", "auditLog", true], ["hod", "read", "auditLog", false],
  ["teacher", "read", "auditLog", false], ["admin", "update", "auditLog", false], ["admin", "update", "retention", true],
  ["admin", "approve", "retention", false], ["principal", "approve", "retention", true], ["principal", "update", "retention", false],
  ["hod", "read", "retention", false],
];

describe("can(): role-permission matrix v1.0", () => {
  it.each(cases)("%s %s %s → %s", (role, action, resource, expected) => {
    expect(can(actors[role], action, r[resource])).toBe(expected);
  });
});

describe("required explicit negatives", () => {
  it("a Learner cannot verify a missed-lesson report", () => {
    expect(can(actors.learner, "verify", r.reportTeacher)).toBe(false);
  });

  it("a Teacher cannot approve a pacing acknowledgement", () => {
    expect(can(actors.teacher, "approve", r.pacingTeacher)).toBe(false);
    expect(can(actors.teacher, "approve", r.pacingD2)).toBe(false);
  });

  it("a Parent cannot read another parent's child", () => {
    expect(can(actors.parent, "read", r.profileL2)).toBe(false);
    expect(can(actors.parent, "read", r.referralL2)).toBe(false);
    expect(can(actors.parent, "create", r.consentL2)).toBe(false);
  });

  it("an HOD cannot act outside their department", () => {
    const hod = actors.hod;
    expect(can(hod, "verify", r.reportD2)).toBe(false);
    expect(can(hod, "create", r.topicD2)).toBe(false);
    expect(can(hod, "approve", r.pacingD2)).toBe(false);
    expect(can(hod, "create", r.reliefD2)).toBe(false);
    expect(can(hod, "read", r.riskL2)).toBe(false);
    expect(can(hod, "export", r.dashboardD2)).toBe(false);
  });
});

describe("cross-cutting rules", () => {
  it.each(ROLES)("%s is denied every resource in another school", (role) => {
    for (const resource of Object.values(r)) {
      for (const action of [
        "read",
        "create",
        "update",
        "verify",
        "approve",
        "export",
        "respond",
      ] as Action[]) {
        expect(can(actors[role], action, { ...resource, schoolId: OTHER } as Resource)).toBe(false);
      }
    }
  });

  it("nobody verifies a report about their own lesson", () => {
    expect(can(actors.teacher, "verify", r.reportTeacher)).toBe(false);
    expect(can(actors.hod, "verify", r.reportAboutHod)).toBe(false);
    const principalOwn = { ...r.reportTeacher, teacherMembershipId: "m-principal" };
    expect(can(actors.principal, "verify", principalOwn)).toBe(false);
  });

  it("an HOD who teaches sees reports about their own lessons, even outside their department", () => {
    const hodOwnD2 = { ...r.reportD2, teacherMembershipId: "m-hod" };
    expect(can(actors.hod, "read", hodOwnD2)).toBe(true);
    expect(can(actors.hod, "respond", hodOwnD2)).toBe(true);
    expect(can(actors.hod, "verify", hodOwnD2)).toBe(false);
    // …but a plain teacher still sees only their own.
    expect(can(actors.teacher, "read", r.reportAboutHod)).toBe(false);
  });

  it("School Admin is a setup role: no access to reports, risk, referrals or lesson records", () => {
    const admin = actors.admin;
    for (const key of [
      "reportTeacher",
      "riskL1",
      "referralL1OwnedByTeacher",
      "lessonTeacher",
      "pacingTeacher",
    ] as const) {
      expect(can(admin, "read", r[key])).toBe(false);
    }
  });

  it("denies actions a resource does not define (deny by default)", () => {
    expect(can(actors.admin, "export", r.structure)).toBe(false);
    expect(can(actors.admin, "verify", r.user)).toBe(false);
    expect(can(actors.principal, "respond", r.notice)).toBe(false);
  });
});
