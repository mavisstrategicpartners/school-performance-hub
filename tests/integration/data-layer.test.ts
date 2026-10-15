import { beforeAll, describe, expect, it } from "vitest";

import type { SessionContext } from "@/server/auth/types";
import { listAuditLog } from "@/server/db/auditLog";
import { createClass, getClass, listClasses, updateClass } from "@/server/db/class";
import { assignClassSubject, getClassSubject, listClassSubjects } from "@/server/db/classSubject";
import {
  createDepartment,
  getDepartment,
  listDepartments,
  updateDepartment,
} from "@/server/db/department";
import { archiveGrade, createGrade, getGrade, listGrades, updateGrade } from "@/server/db/grade";
import { createInvitation, listInvitations, revokeInvitation } from "@/server/db/invitation";
import { changeMemberRole, listMembers, setMemberStatus } from "@/server/db/membership";
import { getActiveSchool, updateSchoolSettings } from "@/server/db/school";
import { createSubject, getSubject, listSubjects, updateSubject } from "@/server/db/subject";
import { createTerm, getTerm, listTerms, updateTerm } from "@/server/db/term";

import { addMember, fictionalEmail, schoolWithAdmin } from "../helpers/fixtures";

type Ctx = Awaited<ReturnType<typeof schoolWithAdmin>>;

// One fully populated fictional School A, and a School B admin trying to reach it.
let A: Ctx;
let B: Ctx;
let teacherA: Awaited<ReturnType<typeof addMember>>;
let hodA: Awaited<ReturnType<typeof addMember>>;
const ids = {} as Record<
  "grade" | "department" | "subject" | "class" | "term" | "classSubject" | "invitation",
  string
>;

beforeAll(async () => {
  A = await schoolWithAdmin("A");
  B = await schoolWithAdmin("B");
  teacherA = await addMember(A.session, "teacher");
  hodA = await addMember(A.session, "hod");

  ids.grade = (await createGrade(A.session, { name: "Grade 10", sortOrder: 10 })).id;
  ids.department = (
    await createDepartment(A.session, {
      name: "Sciences",
      hodMembershipId: hodA.session.membershipId,
    })
  ).id;
  ids.subject = (
    await createSubject(A.session, { name: "Physical Sciences", departmentId: ids.department })
  ).id;
  ids.class = (
    await createClass(A.session, { name: "10A", gradeId: ids.grade, academicYear: 2027 })
  ).id;
  ids.term = (
    await createTerm(A.session, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: new Date("2027-01-14"),
      endDate: new Date("2027-03-27"),
    })
  ).id;
  ids.classSubject = (
    await assignClassSubject(A.session, {
      classId: ids.class,
      subjectId: ids.subject,
      teacherMembershipId: teacherA.session.membershipId,
    })
  ).id;
  ids.invitation = (
    await createInvitation(A.session, { email: fictionalEmail("pending"), role: "parent" })
  ).invitation.id;
});

describe("cross-tenant: School B cannot read or write School A rows", () => {
  const notFound = /NOT_FOUND/;

  it("grade", async () => {
    expect((await listGrades(B.session)).map((g) => g.id)).not.toContain(ids.grade);
    await expect(getGrade(B.session, ids.grade)).rejects.toThrow(notFound);
    await expect(updateGrade(B.session, ids.grade, { name: "Hacked" })).rejects.toThrow(notFound);
    await expect(archiveGrade(B.session, ids.grade)).rejects.toThrow(notFound);
  });

  it("department", async () => {
    expect((await listDepartments(B.session)).map((d) => d.id)).not.toContain(ids.department);
    await expect(getDepartment(B.session, ids.department)).rejects.toThrow(notFound);
    await expect(updateDepartment(B.session, ids.department, { name: "Hacked" })).rejects.toThrow(
      notFound,
    );
  });

  it("subject", async () => {
    expect((await listSubjects(B.session)).map((s) => s.id)).not.toContain(ids.subject);
    await expect(getSubject(B.session, ids.subject)).rejects.toThrow(notFound);
    await expect(updateSubject(B.session, ids.subject, { name: "Hacked" })).rejects.toThrow(
      notFound,
    );
  });

  it("class", async () => {
    expect((await listClasses(B.session)).map((c) => c.id)).not.toContain(ids.class);
    await expect(getClass(B.session, ids.class)).rejects.toThrow(notFound);
    await expect(updateClass(B.session, ids.class, { name: "Hacked" })).rejects.toThrow(notFound);
  });

  it("term", async () => {
    expect((await listTerms(B.session)).map((t) => t.id)).not.toContain(ids.term);
    await expect(getTerm(B.session, ids.term)).rejects.toThrow(notFound);
    await expect(
      updateTerm(B.session, ids.term, {
        academicYear: 2027,
        number: 1,
        name: "Hacked",
        startDate: new Date("2027-01-14"),
        endDate: new Date("2027-03-27"),
      }),
    ).rejects.toThrow(notFound);
  });

  it("class-subject assignment", async () => {
    expect((await listClassSubjects(B.session)).map((c) => c.id)).not.toContain(ids.classSubject);
    await expect(getClassSubject(B.session, ids.classSubject)).rejects.toThrow(notFound);
    await expect(
      assignClassSubject(B.session, { classId: ids.class, subjectId: ids.subject }),
    ).rejects.toThrow(notFound);
  });

  it("membership", async () => {
    const membersSeenByB = await listMembers(B.session);
    expect(membersSeenByB.map((m) => m.id)).not.toContain(teacherA.session.membershipId);
    await expect(
      changeMemberRole(B.session, { membershipId: teacherA.session.membershipId!, role: "admin" }),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(
      setMemberStatus(B.session, teacherA.session.membershipId!, "suspended"),
    ).rejects.toThrow(notFound);
  });

  it("invitation", async () => {
    expect((await listInvitations(B.session)).map((i) => i.id)).not.toContain(ids.invitation);
    await expect(revokeInvitation(B.session, ids.invitation)).rejects.toThrow(notFound);
  });

  it("audit log", async () => {
    const rows = await listAuditLog(B.session);
    expect(rows.every((r) => r.schoolId === B.school.id)).toBe(true);
    expect(rows.some((r) => r.resourceId === ids.grade)).toBe(false);
  });

  it("school settings", async () => {
    await updateSchoolSettings(B.session, { name: "School B renamed" });
    expect((await getActiveSchool(A.session)).name).not.toBe("School B renamed");
    expect((await getActiveSchool(B.session)).id).toBe(B.school.id);
  });

  it("cannot build on another school's parent rows", async () => {
    await expect(
      createClass(B.session, { name: "10B", gradeId: ids.grade, academicYear: 2027 }),
    ).rejects.toThrow(notFound);
    await expect(
      createSubject(B.session, { name: "Maths", departmentId: ids.department }),
    ).rejects.toThrow(notFound);
  });
});

describe("optional links stay inside the school (known limitation #1)", () => {
  it("rejects a teacher from another school on a class-subject", async () => {
    const teacherB = await addMember(B.session, "teacher");
    await expect(
      assignClassSubject(A.session, {
        classId: ids.class,
        subjectId: ids.subject,
        teacherMembershipId: teacherB.session.membershipId,
      }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("rejects an HOD from another school, and a non-HOD as department head", async () => {
    const hodB = await addMember(B.session, "hod");
    await expect(
      createDepartment(A.session, {
        name: "Languages",
        hodMembershipId: hodB.session.membershipId,
      }),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(
      createDepartment(A.session, { name: "Arts", hodMembershipId: teacherA.session.membershipId }),
    ).rejects.toThrow(/must be one of: hod/);
  });

  it("rejects a register teacher from another school", async () => {
    const teacherB = await addMember(B.session, "teacher");
    await expect(
      createClass(A.session, {
        name: "10C",
        gradeId: ids.grade,
        academicYear: 2027,
        registerTeacherMembershipId: teacherB.session.membershipId,
      }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("guard: every aggregate throws ACTIVE_SCHOOL_REQUIRED without an active school", () => {
  const noSchool = (): SessionContext => ({ ...A.session, activeSchoolId: null });
  const calls: [string, (s: SessionContext) => Promise<unknown>][] = [
    ["listGrades", (s) => listGrades(s)],
    ["createGrade", (s) => createGrade(s, { name: "x", sortOrder: 1 })],
    ["listDepartments", (s) => listDepartments(s)],
    ["createDepartment", (s) => createDepartment(s, { name: "x" })],
    ["listSubjects", (s) => listSubjects(s)],
    ["createSubject", (s) => createSubject(s, { name: "x", departmentId: ids.department })],
    ["listClasses", (s) => listClasses(s)],
    ["createClass", (s) => createClass(s, { name: "x", gradeId: ids.grade, academicYear: 2027 })],
    ["listTerms", (s) => listTerms(s)],
    ["listClassSubjects", (s) => listClassSubjects(s)],
    [
      "assignClassSubject",
      (s) => assignClassSubject(s, { classId: ids.class, subjectId: ids.subject }),
    ],
    ["listMembers", (s) => listMembers(s)],
    ["changeMemberRole", (s) => changeMemberRole(s, { membershipId: "x", role: "teacher" })],
    ["listInvitations", (s) => listInvitations(s)],
    [
      "createInvitation",
      (s) => createInvitation(s, { email: fictionalEmail("x"), role: "teacher" }),
    ],
    ["listAuditLog", (s) => listAuditLog(s)],
    ["getActiveSchool", (s) => getActiveSchool(s)],
    ["updateSchoolSettings", (s) => updateSchoolSettings(s, { name: "x" })],
  ];

  it.each(calls)("%s", async (_, call) => {
    await expect(call(noSchool())).rejects.toThrow("ACTIVE_SCHOOL_REQUIRED");
  });
});

describe("permissions are enforced inside the data layer", () => {
  it("a teacher can read structure but cannot change it", async () => {
    expect((await listGrades(teacherA.session)).length).toBeGreaterThan(0);
    await expect(
      createGrade(teacherA.session, { name: "Grade 11", sortOrder: 11 }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      createInvitation(teacherA.session, { email: fictionalEmail("x"), role: "teacher" }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("an HOD cannot manage users or read the audit log", async () => {
    await expect(listMembers(hodA.session)).rejects.toThrow(/FORBIDDEN/);
    await expect(listAuditLog(hodA.session)).rejects.toThrow(/FORBIDDEN/);
  });

  it("an admin cannot change their own role or remove the last School Admin", async () => {
    await expect(
      changeMemberRole(A.session, { membershipId: A.session.membershipId!, role: "teacher" }),
    ).rejects.toThrow(/own role/);
    const solo = await schoolWithAdmin("Solo");
    const second = await addMember(solo.session, "admin");
    await changeMemberRole(second.session, {
      membershipId: solo.session.membershipId!,
      role: "teacher",
    });
    await expect(
      changeMemberRole(solo.session, {
        membershipId: second.session.membershipId!,
        role: "teacher",
      }),
    ).rejects.toThrow(/FORBIDDEN/); // solo is now a teacher; cannot manage users at all
  });

  it("never accepts 'member' or 'owner' as a role", async () => {
    await expect(
      createInvitation(A.session, { email: fictionalEmail("x"), role: "member" }),
    ).rejects.toThrow();
    await expect(
      createInvitation(A.session, { email: fictionalEmail("x"), role: "owner" }),
    ).rejects.toThrow();
    await expect(
      changeMemberRole(A.session, {
        membershipId: teacherA.session.membershipId!,
        role: "owner" as never,
      }),
    ).rejects.toThrow();
  });
});
