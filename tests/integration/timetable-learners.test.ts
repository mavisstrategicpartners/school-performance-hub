import { beforeAll, describe, expect, it } from "vitest";

import type { SessionContext } from "@/server/auth/types";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { linkGuardian, listGuardianLinks, listMyChildren } from "@/server/db/guardianLink";
import {
  createLearnerProfile,
  getLearnerProfile,
  listLearners,
  updateLearnerProfile,
} from "@/server/db/learnerProfile";
import { createSubject } from "@/server/db/subject";
import { createTerm, getCurrentTerm } from "@/server/db/term";
import { createPeriod, getPeriod, listPeriods, updatePeriod } from "@/server/db/timetablePeriod";
import {
  createSlot,
  getTimetableForClass,
  getTimetableForTeacher,
  updateSlot,
} from "@/server/db/timetableSlot";

import { addLearnerAccount, addMember, refreshSession, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let teacher: Member,
  teacher2: Member,
  hod: Member,
  principal: Member,
  parent: Member,
  otherParent: Member;
let learner: Awaited<ReturnType<typeof addLearnerAccount>>;
let teacherB: Member;
const id = {} as Record<string, string>;

const slot = (over: Partial<Record<string, string>> = {}) => ({
  termId: id.term,
  classId: id.c1,
  subjectId: id.maths,
  teacherMembershipId: teacher.session.membershipId!,
  periodId: id.p1,
  day: "MONDAY" as const,
  ...over,
});

beforeAll(async () => {
  A = await schoolWithAdmin("TT-A");
  B = await schoolWithAdmin("TT-B");
  [teacher, teacher2, hod, principal, parent, otherParent] = await Promise.all([
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "hod"),
    addMember(A.session, "principal"),
    addMember(A.session, "parent"),
    addMember(A.session, "parent"),
  ]);
  teacherB = await addMember(B.session, "teacher");
  learner = await addLearnerAccount(A.school.id, A.school.slug);

  const s = A.session;
  const grade = await createGrade(s, { name: "Grade 8", sortOrder: 8 });
  const sciences = await createDepartment(s, {
    name: "Sciences",
    hodMembershipId: hod.session.membershipId,
  });
  const languages = await createDepartment(s, { name: "Languages" });
  id.maths = (await createSubject(s, { name: "Mathematics", departmentId: sciences.id })).id;
  id.english = (await createSubject(s, { name: "English HL", departmentId: languages.id })).id;
  id.c1 = (await createClass(s, { name: "8A", gradeId: grade.id, academicYear: 2027 })).id;
  id.c2 = (await createClass(s, { name: "8B", gradeId: grade.id, academicYear: 2027 })).id;
  await assignClassSubject(s, {
    classId: id.c1,
    subjectId: id.maths,
    teacherMembershipId: teacher.session.membershipId,
  });
  await assignClassSubject(s, {
    classId: id.c1,
    subjectId: id.english,
    teacherMembershipId: teacher2.session.membershipId,
  });
  await assignClassSubject(s, {
    classId: id.c2,
    subjectId: id.english,
    teacherMembershipId: teacher2.session.membershipId,
  });
  id.term = (
    await createTerm(s, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: new Date("2027-01-14"),
      endDate: new Date("2027-03-27"),
    })
  ).id;
  id.p1 = (
    await createPeriod(s, { name: "Period 1", sortOrder: 1, startTime: "07:45", endTime: "08:40" })
  ).id;
  id.p2 = (
    await createPeriod(s, { name: "Period 2", sortOrder: 2, startTime: "08:40", endTime: "09:35" })
  ).id;
  id.break = (
    await createPeriod(s, {
      name: "Break",
      sortOrder: 3,
      startTime: "09:35",
      endTime: "10:00",
      isTeaching: false,
    })
  ).id;

  id.lrn1 = (
    await createLearnerProfile(s, {
      firstName: "Thandi",
      lastName: "Fictional",
      admissionNumber: "A001",
      classId: id.c1,
      membershipId: learner.membershipId,
    })
  ).id;
  id.lrn2 = (
    await createLearnerProfile(s, {
      firstName: "Sipho",
      lastName: "Fictional",
      admissionNumber: "A002",
      classId: id.c2,
    })
  ).id;
  await linkGuardian(s, {
    learnerId: id.lrn1,
    parentMembershipId: parent.session.membershipId!,
    relationship: "Mother",
  });
  await linkGuardian(s, {
    learnerId: id.lrn2,
    parentMembershipId: otherParent.session.membershipId!,
  });

  id.slot = (await createSlot(s, slot())).id;
  // B has its own minimal structure, so B-side calls fail on A's ids rather than on missing data.
  id.bTerm = (
    await createTerm(B.session, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: new Date("2027-01-14"),
      endDate: new Date("2027-03-27"),
    })
  ).id;
});

describe("timetable periods", () => {
  it("admin creates and updates; staff can list; a break is non-teaching", async () => {
    const updated = await updatePeriod(A.session, id.p2, {
      name: "Period 2",
      sortOrder: 2,
      startTime: "08:40",
      endTime: "09:30",
    });
    expect(updated.endTime).toBe("09:30");
    const periods = await listPeriods(teacher.session);
    expect(periods.map((p) => p.name)).toEqual(["Period 1", "Period 2", "Break"]);
    expect(periods.find((p) => p.name === "Break")?.isTeaching).toBe(false);
  });

  it("rejects bad times", async () => {
    await expect(
      createPeriod(A.session, { name: "Bad", sortOrder: 9, startTime: "10:00", endTime: "09:00" }),
    ).rejects.toThrow(/after start/);
    await expect(
      createPeriod(A.session, { name: "Bad2", sortOrder: 9, startTime: "7:45", endTime: "09:00" }),
    ).rejects.toThrow(/24-hour/);
  });

  it("only School Admin can change periods", async () => {
    for (const m of [teacher, hod, principal]) {
      await expect(
        createPeriod(m.session, { name: "X", sortOrder: 20, startTime: "13:00", endTime: "13:30" }),
      ).rejects.toThrow(/FORBIDDEN/);
    }
    await expect(listPeriods(parent.session)).rejects.toThrow(/FORBIDDEN/);
  });

  it("cross-tenant: School B cannot see or change School A periods", async () => {
    expect((await listPeriods(B.session)).map((p) => p.id)).not.toContain(id.p1);
    await expect(getPeriod(B.session, id.p1)).rejects.toThrow(/NOT_FOUND/);
    await expect(
      updatePeriod(B.session, id.p1, {
        name: "Hacked",
        sortOrder: 1,
        startTime: "07:00",
        endTime: "08:00",
      }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("timetable slots: booking rules", () => {
  it("rejects double-booking a class (same term, day, period)", async () => {
    await expect(
      createSlot(
        A.session,
        slot({ subjectId: id.english, teacherMembershipId: teacher2.session.membershipId! }),
      ),
    ).rejects.toThrow("SLOT_CONFLICT: class");
  });

  it("rejects double-booking a teacher (same term, day, period)", async () => {
    await expect(
      createSlot(A.session, slot({ classId: id.c2, subjectId: id.english })),
    ).rejects.toThrow("SLOT_CONFLICT: teacher");
  });

  it("the database itself rejects both double-bookings (unique constraints)", async () => {
    const base = {
      schoolId: A.school.id,
      termId: id.term,
      periodId: id.p1,
      day: "MONDAY" as const,
    };
    await expect(
      prisma.timetableSlot.create({
        data: {
          ...base,
          classId: id.c1,
          subjectId: id.english,
          teacherMembershipId: teacher2.session.membershipId!,
        },
      }),
    ).rejects.toThrow(/Unique constraint|classId/);
    await expect(
      prisma.timetableSlot.create({
        data: {
          ...base,
          classId: id.c2,
          subjectId: id.english,
          teacherMembershipId: teacher.session.membershipId!,
        },
      }),
    ).rejects.toThrow(/Unique constraint|teacherMembershipId/);
  });

  it("allows the same class and teacher at a different period or day", async () => {
    await createSlot(A.session, slot({ periodId: id.p2 }));
    await createSlot(A.session, slot({ day: "TUESDAY" }));
  });

  it("rejects a break, an unassigned subject, a non-teaching role and a teacher from another school", async () => {
    await expect(createSlot(A.session, slot({ periodId: id.break }))).rejects.toThrow(
      /not a teaching period/,
    );
    await expect(createSlot(A.session, slot({ classId: id.c2, day: "FRIDAY" }))).rejects.toThrow(
      /not assigned to this class/,
    );
    await expect(
      createSlot(
        A.session,
        slot({ day: "FRIDAY", teacherMembershipId: parent.session.membershipId! }),
      ),
    ).rejects.toThrow(/must be one of/);
    await expect(
      createSlot(
        A.session,
        slot({ day: "FRIDAY", teacherMembershipId: teacherB.session.membershipId! }),
      ),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("moves a slot, and refuses to move it into a clash", async () => {
    const wed = await createSlot(A.session, slot({ day: "WEDNESDAY" }));
    const moved = await updateSlot(A.session, wed.id, slot({ day: "THURSDAY" }));
    expect(moved.day).toBe("THURSDAY");
    await expect(updateSlot(A.session, wed.id, slot({ day: "MONDAY" }))).rejects.toThrow(
      "SLOT_CONFLICT",
    );
  });

  it("only School Admin can edit the timetable", async () => {
    for (const m of [teacher, hod, principal]) {
      await expect(createSlot(m.session, slot({ day: "FRIDAY" }))).rejects.toThrow(/FORBIDDEN/);
    }
  });
});

describe("timetable reads (G-16)", () => {
  it("staff read any class and any teacher's timetable", async () => {
    for (const m of [teacher, teacher2, hod, principal]) {
      expect((await getTimetableForClass(m.session, id.c1, id.term)).length).toBeGreaterThan(0);
      expect(
        (await getTimetableForTeacher(m.session, teacher.session.membershipId!, id.term)).length,
      ).toBeGreaterThan(0);
    }
    expect(await getTimetableForClass(A.session, id.c2, id.term)).toEqual([]);
  });

  it("returns lessons in week order with period, subject, class and teacher", async () => {
    const week = await getTimetableForTeacher(
      teacher.session,
      teacher.session.membershipId!,
      id.term,
    );
    expect(week[0]).toMatchObject({
      day: "MONDAY",
      period: { name: "Period 1" },
      subject: { name: "Mathematics" },
      class: { name: "8A" },
    });
    const days = week.map((w) => w.day);
    expect(days).toEqual(
      [...days].sort(
        (a, b) =>
          ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"].indexOf(a) -
          ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"].indexOf(b),
      ),
    );
  });

  it("a learner reads only their own class, never a teacher's timetable", async () => {
    expect((await getTimetableForClass(learner.session, id.c1, id.term)).length).toBeGreaterThan(0);
    await expect(getTimetableForClass(learner.session, id.c2, id.term)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(
      getTimetableForTeacher(learner.session, teacher.session.membershipId!, id.term),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("a parent reads only a linked child's class, never a teacher's timetable", async () => {
    expect((await getTimetableForClass(parent.session, id.c1, id.term)).length).toBeGreaterThan(0);
    await expect(getTimetableForClass(parent.session, id.c2, id.term)).rejects.toThrow(/FORBIDDEN/);
    await expect(
      getTimetableForTeacher(parent.session, teacher.session.membershipId!, id.term),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("cross-tenant: School B cannot read or write School A timetables", async () => {
    await expect(getTimetableForClass(B.session, id.c1, id.term)).rejects.toThrow(/NOT_FOUND/);
    await expect(getTimetableForClass(B.session, id.c1, id.bTerm)).rejects.toThrow(/NOT_FOUND/);
    await expect(
      getTimetableForTeacher(B.session, teacher.session.membershipId!, id.bTerm),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(
      createSlot(
        B.session,
        slot({ termId: id.bTerm, teacherMembershipId: teacherB.session.membershipId! }),
      ),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(updateSlot(B.session, id.slot, slot({ termId: id.bTerm }))).rejects.toThrow(
      /NOT_FOUND/,
    );
  });

  it("getCurrentTerm picks the running term, else the next, else the latest", async () => {
    expect((await getCurrentTerm(teacher.session, new Date("2027-02-01")))?.id).toBe(id.term);
    expect((await getCurrentTerm(teacher.session, new Date("2026-11-01")))?.id).toBe(id.term);
    expect((await getCurrentTerm(teacher.session, new Date("2027-12-01")))?.id).toBe(id.term);
  });
});

describe("learner profiles", () => {
  it("admin and principal see the whole roster", async () => {
    for (const s of [A.session, principal.session]) {
      const ids = (await listLearners(s)).map((l) => l.id);
      expect(ids).toEqual(expect.arrayContaining([id.lrn1, id.lrn2]));
    }
  });

  it("a teacher sees only classes they teach; an HOD classes their department teaches", async () => {
    expect((await listLearners(teacher.session, { classId: id.c1 })).map((l) => l.id)).toEqual([
      id.lrn1,
    ]);
    await expect(listLearners(teacher.session, { classId: id.c2 })).rejects.toThrow(/FORBIDDEN/);
    await expect(listLearners(teacher.session)).rejects.toThrow(/FORBIDDEN/);
    expect((await listLearners(hod.session, { classId: id.c1 })).length).toBe(1); // Sciences teaches 8A
    await expect(listLearners(hod.session, { classId: id.c2 })).rejects.toThrow(/FORBIDDEN/); // only English in 8B
  });

  it("parents and learners never get lists", async () => {
    await expect(listLearners(parent.session, { classId: id.c1 })).rejects.toThrow(/FORBIDDEN/);
    await expect(listLearners(learner.session, { classId: id.c1 })).rejects.toThrow(/FORBIDDEN/);
  });

  it("individual profiles follow relationships", async () => {
    expect((await getLearnerProfile(parent.session, id.lrn1)).firstName).toBe("Thandi");
    await expect(getLearnerProfile(parent.session, id.lrn2)).rejects.toThrow(/FORBIDDEN/); // another parent's child
    expect((await getLearnerProfile(learner.session, id.lrn1)).id).toBe(id.lrn1);
    await expect(getLearnerProfile(learner.session, id.lrn2)).rejects.toThrow(/FORBIDDEN/);
    expect((await getLearnerProfile(teacher.session, id.lrn1)).id).toBe(id.lrn1);
    await expect(getLearnerProfile(teacher.session, id.lrn2)).rejects.toThrow(/FORBIDDEN/);
  });

  it("only School Admin creates or changes learners; the account must be a learner in this school", async () => {
    await expect(
      createLearnerProfile(teacher.session, {
        firstName: "X",
        lastName: "Y",
        admissionNumber: "A900",
        classId: id.c1,
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      createLearnerProfile(A.session, {
        firstName: "X",
        lastName: "Y",
        admissionNumber: "A901",
        classId: id.c1,
        membershipId: teacher.session.membershipId,
      }),
    ).rejects.toThrow(/must be one of: learner/);
    const moved = await updateLearnerProfile(A.session, id.lrn2, { classId: id.c1 });
    expect(moved.classId).toBe(id.c1);
    await updateLearnerProfile(A.session, id.lrn2, { classId: id.c2 });
  });

  it("cross-tenant: School B cannot see or change School A learners", async () => {
    expect((await listLearners(B.session)).map((l) => l.id)).not.toContain(id.lrn1);
    await expect(getLearnerProfile(B.session, id.lrn1)).rejects.toThrow(/NOT_FOUND/);
    await expect(updateLearnerProfile(B.session, id.lrn1, { firstName: "Hacked" })).rejects.toThrow(
      /NOT_FOUND/,
    );
    await expect(
      createLearnerProfile(B.session, {
        firstName: "X",
        lastName: "Y",
        admissionNumber: "B1",
        classId: id.c1,
      }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("guardian links", () => {
  it("a parent sees only their own linked children", async () => {
    const mine = await listMyChildren(await refreshSession(parent.headers));
    expect(mine.map((c) => c.id)).toEqual([id.lrn1]);
    await expect(listMyChildren(teacher.session)).rejects.toThrow(/FORBIDDEN/);
  });

  it("only a parent-role member can be linked, only by School Admin, only once", async () => {
    await expect(
      linkGuardian(A.session, {
        learnerId: id.lrn2,
        parentMembershipId: teacher.session.membershipId!,
      }),
    ).rejects.toThrow(/must be one of: parent/);
    await expect(
      linkGuardian(teacher.session, {
        learnerId: id.lrn2,
        parentMembershipId: parent.session.membershipId!,
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      linkGuardian(A.session, {
        learnerId: id.lrn1,
        parentMembershipId: parent.session.membershipId!,
      }),
    ).rejects.toThrow();
    expect((await listGuardianLinks(A.session, { learnerId: id.lrn1 })).length).toBe(1);
    await expect(listGuardianLinks(teacher.session)).rejects.toThrow(/FORBIDDEN/);
  });

  it("cross-tenant: School B cannot link or list School A learners", async () => {
    const parentB = await addMember(B.session, "parent");
    await expect(
      linkGuardian(B.session, {
        learnerId: id.lrn1,
        parentMembershipId: parentB.session.membershipId!,
      }),
    ).rejects.toThrow(/NOT_FOUND/);
    expect((await listGuardianLinks(B.session)).some((l) => l.learner.id === id.lrn1)).toBe(false);
  });
});

describe("guard: every new function throws ACTIVE_SCHOOL_REQUIRED without an active school", () => {
  const none = (): SessionContext => ({ ...A.session, activeSchoolId: null });
  const calls: [string, (s: SessionContext) => Promise<unknown>][] = [
    ["listPeriods", (s) => listPeriods(s)],
    [
      "createPeriod",
      (s) => createPeriod(s, { name: "x", sortOrder: 40, startTime: "13:00", endTime: "13:30" }),
    ],
    [
      "updatePeriod",
      (s) =>
        updatePeriod(s, id.p1, { name: "x", sortOrder: 1, startTime: "07:00", endTime: "08:00" }),
    ],
    ["createSlot", (s) => createSlot(s, slot({ day: "FRIDAY" }))],
    ["updateSlot", (s) => updateSlot(s, id.slot, slot())],
    ["getTimetableForClass", (s) => getTimetableForClass(s, id.c1, id.term)],
    [
      "getTimetableForTeacher",
      (s) => getTimetableForTeacher(s, teacher.session.membershipId!, id.term),
    ],
    ["getCurrentTerm", (s) => getCurrentTerm(s)],
    ["listLearners", (s) => listLearners(s)],
    ["getLearnerProfile", (s) => getLearnerProfile(s, id.lrn1)],
    [
      "createLearnerProfile",
      (s) =>
        createLearnerProfile(s, {
          firstName: "x",
          lastName: "y",
          admissionNumber: "Z1",
          classId: id.c1,
        }),
    ],
    ["updateLearnerProfile", (s) => updateLearnerProfile(s, id.lrn1, { firstName: "x" })],
    [
      "linkGuardian",
      (s) =>
        linkGuardian(s, { learnerId: id.lrn1, parentMembershipId: parent.session.membershipId! }),
    ],
    ["listGuardianLinks", (s) => listGuardianLinks(s)],
    ["listMyChildren", (s) => listMyChildren(s)],
  ];
  it.each(calls)("%s", async (_, call) => {
    await expect(call(none())).rejects.toThrow("ACTIVE_SCHOOL_REQUIRED");
  });
});

describe("every new write path writes exactly one audit row", () => {
  async function oneRow(action: string, write: () => Promise<{ id: string }>) {
    const before = await prisma.auditLog.count({ where: { schoolId: A.school.id } });
    const result = await write();
    const rows = await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, resourceId: result.id, action },
    });
    expect(await prisma.auditLog.count({ where: { schoolId: A.school.id } })).toBe(before + 1);
    expect(rows).toHaveLength(1);
    expect(rows[0].actorUserId).toBe(A.adminUserId);
  }

  it("period, slot, learner and guardian writes", async () => {
    await oneRow("timetablePeriod.create", () =>
      createPeriod(A.session, {
        name: "Period 4",
        sortOrder: 4,
        startTime: "10:00",
        endTime: "10:55",
      }),
    );
    await oneRow("timetablePeriod.update", () =>
      updatePeriod(A.session, id.p1, {
        name: "Period 1",
        sortOrder: 1,
        startTime: "07:45",
        endTime: "08:40",
      }),
    );
    const s = await createSlot(A.session, slot({ day: "FRIDAY", periodId: id.p2 }));
    await oneRow("timetableSlot.update", () =>
      updateSlot(A.session, s.id, slot({ day: "FRIDAY", periodId: id.p1 })),
    );
    await oneRow("timetableSlot.create", () =>
      createSlot(A.session, slot({ day: "THURSDAY", periodId: id.p2 })),
    );
    const l = await createLearnerProfile(A.session, {
      firstName: "Audit",
      lastName: "Fictional",
      admissionNumber: "A777",
      classId: id.c1,
    });
    await oneRow("learnerProfile.update", () =>
      updateLearnerProfile(A.session, l.id, { firstName: "Audited" }),
    );
    await oneRow("learnerProfile.create", () =>
      createLearnerProfile(A.session, {
        firstName: "Two",
        lastName: "Fictional",
        admissionNumber: "A778",
        classId: id.c1,
      }),
    );
    await oneRow("guardianLink.create", () =>
      linkGuardian(A.session, {
        learnerId: l.id,
        parentMembershipId: otherParent.session.membershipId!,
      }),
    );
  });
});
