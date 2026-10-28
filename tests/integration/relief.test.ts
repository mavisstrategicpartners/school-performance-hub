import { beforeAll, describe, expect, it } from "vitest";

import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { getTodaysLessons, markLesson } from "@/server/db/lessonRecord";
import {
  assignRelief,
  confirmRelief,
  declineRelief,
  getReliefBoard,
  setStaffStatus,
} from "@/server/db/relief";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";

import { addMember, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, hod: Member, hodLang: Member;
let absent: Member, busy: Member, free: Member, spare: Member;
const id = {} as Record<string, string>;

// Monday of week 2 (term starts Monday 11 Jan 2027). The school is in Africa/Johannesburg.
const MONDAY = new Date("2027-01-18T08:00:00Z");
const mid = (m: Member) => m.session.membershipId!;

beforeAll(async () => {
  A = await schoolWithAdmin("REL-A");
  B = await schoolWithAdmin("REL-B");
  [principal, hod, hodLang, absent, busy, free, spare] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "hod"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
  ]);
  const s = A.session;
  const grade = await createGrade(s, { name: "Grade 9", sortOrder: 9 });
  const sciences = await createDepartment(s, { name: "Sciences", hodMembershipId: mid(hod) });
  const languages = await createDepartment(s, { name: "Languages", hodMembershipId: mid(hodLang) });
  id.maths = (await createSubject(s, { name: "Mathematics", departmentId: sciences.id })).id;
  id.english = (await createSubject(s, { name: "English", departmentId: languages.id })).id;
  const cls = async (name: string) =>
    (await createClass(s, { name, gradeId: grade.id, academicYear: 2027 })).id;
  id.c9a = await cls("9A");
  id.c9b = await cls("9B");
  id.c9c = await cls("9C");
  const teach = (classId: string, subjectId: string, m: Member) =>
    assignClassSubject(s, { classId, subjectId, teacherMembershipId: mid(m) });
  await teach(id.c9a, id.maths, absent);
  await teach(id.c9c, id.maths, absent);
  await teach(id.c9b, id.english, busy);
  await teach(id.c9b, id.maths, free);
  id.term = (
    await createTerm(s, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: "2027-01-11",
      endDate: "2027-03-26",
    })
  ).id;
  const period = (n: number, start: string, end: string) =>
    createPeriod(s, { name: `Period ${n}`, sortOrder: n, startTime: start, endTime: end });
  const p1 = await period(1, "07:45", "08:45");
  const p2 = await period(2, "08:45", "09:45");
  const slot = (classId: string, subjectId: string, m: Member, periodId: string) =>
    createSlot(s, {
      termId: id.term,
      classId,
      subjectId,
      teacherMembershipId: mid(m),
      periodId,
      day: "MONDAY",
    }).then((x) => x.id);
  // P1: absent teaches 9A Maths, busy teaches 9B English. P2: absent 9C Maths, free 9B Maths.
  id.mathsP1 = await slot(id.c9a, id.maths, absent, p1.id);
  id.englishP1 = await slot(id.c9b, id.english, busy, p1.id);
  id.mathsP2 = await slot(id.c9c, id.maths, absent, p2.id);
  id.freeP2 = await slot(id.c9b, id.maths, free, p2.id);
});

describe("staff status", () => {
  it("the Admin records leave and the Principal changes it, both audited", async () => {
    const leave = await setStaffStatus(
      A.session,
      { membershipId: mid(absent), status: "approved_leave", note: "Training" },
      MONDAY,
    );
    expect(leave).toMatchObject({ status: "approved_leave", note: "Training" });
    const duty = await setStaffStatus(
      principal.session,
      { membershipId: mid(absent), status: "duty" },
      MONDAY,
    );
    expect(duty.id).toBe(leave.id);
    const rows = await prisma.auditLog.findMany({
      where: { resourceType: "StaffStatus", resourceId: leave.id },
      orderBy: { createdAt: "asc" },
    });
    expect(rows.map((r) => r.action)).toEqual(["staffStatus.create", "staffStatus.update"]);
    // Back to leave for the rest of the file.
    await setStaffStatus(
      A.session,
      { membershipId: mid(absent), status: "approved_leave" },
      MONDAY,
    );
  });

  it("only the Admin and Principal record it (G-02); never another school", async () => {
    const input = { membershipId: mid(busy), status: "duty" as const };
    await expect(setStaffStatus(hod.session, input, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(setStaffStatus(busy.session, input, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(setStaffStatus(B.session, input, MONDAY)).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("relief board", () => {
  it("lists the away teacher's lessons as uncovered, with free teachers best first", async () => {
    const board = await getReliefBoard(principal.session, MONDAY);
    expect(board.date).toBe("2027-01-18");
    expect(board.lessons.map((l) => [l.id, l.cover, l.canAssign, l.canConfirm])).toEqual([
      [id.mathsP1, "uncovered", true, false],
      [id.mathsP2, "uncovered", true, false],
    ]);
    // P1: busy has a lesson; HODs and the away teacher never relieve. free teaches Maths.
    expect(board.lessons[0].suggestions.map((s) => [s.membershipId, s.match])).toEqual([
      [mid(free), "subject"],
      [mid(spare), "other"],
    ]);
    // P2: free has their own lesson then; busy is free (only teaches P1) but has more lessons.
    expect(board.lessons[1].suggestions.map((s) => s.membershipId)).toEqual([
      mid(spare),
      mid(busy),
    ]);
    expect(board.canRecordStatus).toBe(true);
    expect(board.statuses.map((s) => [s.membershipId, s.status])).toEqual([
      [mid(absent), "approved_leave"],
    ]);
  });

  it("an HOD sees only their department's lessons and no staff statuses", async () => {
    const sciences = await getReliefBoard(hod.session, MONDAY);
    expect(sciences.lessons.map((l) => l.id)).toEqual([id.mathsP1, id.mathsP2]);
    expect(sciences.lessons[0].canAssign).toBe(true);
    expect([sciences.canRecordStatus, sciences.statuses]).toEqual([false, []]);
    expect((await getReliefBoard(hodLang.session, MONDAY)).lessons).toEqual([]);
  });

  it("the Admin sees every lesson but cannot assign; teachers are refused", async () => {
    const admin = await getReliefBoard(A.session, MONDAY);
    expect(admin.lessons.map((l) => [l.canAssign, l.suggestions])).toEqual([
      [false, []],
      [false, []],
    ]);
    await expect(getReliefBoard(free.session, MONDAY)).rejects.toThrow(/FORBIDDEN/);
  });
});

describe("assigning and confirming relief", () => {
  it("refuses the Admin (confirms, never initiates), an HOD of another department, another school", async () => {
    const input = { slotId: id.mathsP1, reliefMembershipId: mid(free) };
    await expect(assignRelief(A.session, input, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(assignRelief(hodLang.session, input, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(assignRelief(B.session, input, MONDAY)).rejects.toThrow(/NOT_FOUND/);
  });

  it("refuses a teacher who isn't free, and a lesson whose teacher is present", async () => {
    await expect(
      assignRelief(hod.session, { slotId: id.mathsP1, reliefMembershipId: mid(busy) }, MONDAY),
    ).rejects.toThrow(/isn't free in this period/);
    await expect(
      assignRelief(hod.session, { slotId: id.mathsP2, reliefMembershipId: mid(free) }, MONDAY),
    ).rejects.toThrow(/isn't free in this period/);
    await expect(
      assignRelief(
        principal.session,
        { slotId: id.englishP1, reliefMembershipId: mid(spare) },
        MONDAY,
      ),
    ).rejects.toThrow(/isn't on leave or duty today/);
  });

  it("the HOD assigns (pending, audited); the Admin alone confirms it", async () => {
    const relief = await assignRelief(
      hod.session,
      { slotId: id.mathsP1, reliefMembershipId: mid(free) },
      MONDAY,
    );
    expect(relief).toMatchObject({
      status: "pending",
      absentMembershipId: mid(absent),
      assignedByMembershipId: mid(hod),
    });
    id.relief = relief.id;
    await expect(
      assignRelief(hod.session, { slotId: id.mathsP1, reliefMembershipId: mid(spare) }, MONDAY),
    ).rejects.toThrow(/already has relief/);

    // Pending: shown on the board; not yet on the relief teacher's day.
    const board = await getReliefBoard(A.session, MONDAY);
    expect(board.lessons.find((l) => l.id === id.mathsP1)).toMatchObject({
      cover: "pending",
      canConfirm: true,
    });
    expect((await getTodaysLessons(free.session, MONDAY)).lessons.map((l) => l.id)).toEqual([
      id.freeP2,
    ]);

    await expect(confirmRelief(principal.session, relief.id, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(confirmRelief(hod.session, relief.id, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    const confirmed = await confirmRelief(A.session, relief.id, MONDAY);
    expect(confirmed).toMatchObject({
      status: "confirmed",
      confirmedByMembershipId: A.session.membershipId,
    });
    await expect(confirmRelief(A.session, relief.id, MONDAY)).rejects.toThrow(/already confirmed/);

    const actions = await prisma.auditLog.findMany({
      where: { resourceType: "ReliefAssignment", resourceId: relief.id },
      orderBy: { createdAt: "asc" },
    });
    expect(actions.map((a) => a.action)).toEqual(["relief.assign", "relief.confirm"]);
  });

  it("once confirmed, the relief teacher sees the lesson today and can mark it", async () => {
    const { lessons } = await getTodaysLessons(free.session, MONDAY);
    const lesson = lessons.find((l) => l.id === id.mathsP1)!;
    expect(lesson.reliefFor).toBe(absent.session.user.name);
    expect(lessons.find((l) => l.id === id.freeP2)?.reliefFor).toBeNull();

    const record = await markLesson(free.session, { slotId: id.mathsP1, status: "done" }, MONDAY);
    expect(record.recordedByMembershipId).toBe(mid(free));
    // Someone else who isn't the relief teacher still can't.
    await expect(
      markLesson(spare.session, { slotId: id.mathsP1, status: "done" }, MONDAY),
    ).rejects.toThrow(/FORBIDDEN/);
    const after = await getReliefBoard(principal.session, MONDAY);
    expect(after.lessons.find((l) => l.id === id.mathsP1)?.cover).toBe("covered");
  });

  it("the Admin declines a pending relief: removed, audited, and the lesson is uncovered again", async () => {
    const relief = await assignRelief(
      principal.session,
      { slotId: id.mathsP2, reliefMembershipId: mid(spare) },
      MONDAY,
    );
    await declineRelief(A.session, relief.id, MONDAY);
    expect(await prisma.reliefAssignment.count({ where: { id: relief.id } })).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { resourceId: relief.id, action: "relief.decline" },
      }),
    ).toBe(1);
    const board = await getReliefBoard(principal.session, MONDAY);
    expect(board.lessons.find((l) => l.id === id.mathsP2)?.cover).toBe("uncovered");
  });
});
