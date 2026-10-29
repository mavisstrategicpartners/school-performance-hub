import { beforeAll, describe, expect, it } from "vitest";

import { assignClassSubject } from "@/server/db/classSubject";
import { createClass } from "@/server/db/class";
import { prisma } from "@/server/db/client";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { getTodaysLessons, markLesson } from "@/server/db/lessonRecord";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";

import { addMember, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let teacher: Member, teacher2: Member, hod: Member;
const id = {} as Record<string, string>;

// Term starts Monday 11 Jan 2027, so Monday 18 Jan is week 2. Times are UTC; the school is in
// Africa/Johannesburg (UTC+2).
const MONDAY_WEEK_2 = new Date("2027-01-18T08:00:00Z");
const TUESDAY_WEEK_2 = new Date("2027-01-19T08:00:00Z");

beforeAll(async () => {
  A = await schoolWithAdmin("LR-A");
  B = await schoolWithAdmin("LR-B");
  [teacher, teacher2, hod] = await Promise.all([
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "hod"),
  ]);

  const s = A.session;
  const grade = await createGrade(s, { name: "Grade 9", sortOrder: 9 });
  id.grade = grade.id;
  const sciences = await createDepartment(s, {
    name: "Sciences",
    hodMembershipId: hod.session.membershipId,
  });
  id.maths = (await createSubject(s, { name: "Mathematics", departmentId: sciences.id })).id;
  id.science = (await createSubject(s, { name: "Natural Sciences", departmentId: sciences.id })).id;
  id.c1 = (await createClass(s, { name: "9A", gradeId: grade.id, academicYear: 2027 })).id;
  await assignClassSubject(s, {
    classId: id.c1,
    subjectId: id.maths,
    teacherMembershipId: teacher.session.membershipId,
  });
  id.term = (
    await createTerm(s, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: "2027-01-11",
      endDate: "2027-03-26",
    })
  ).id;
  const p1 = await createPeriod(s, {
    name: "Period 1",
    sortOrder: 1,
    startTime: "07:45",
    endTime: "08:45",
  });
  id.slot = (
    await createSlot(s, {
      termId: id.term,
      classId: id.c1,
      subjectId: id.maths,
      teacherMembershipId: teacher.session.membershipId!,
      periodId: p1.id,
      day: "MONDAY",
    })
  ).id;

  // No topic data layer yet (admin entry + CSV is the next task): write fixtures directly.
  const topic = (week: number, title: string, subjectId = id.maths) =>
    prisma.curriculumTopic.create({
      data: { schoolId: A.school.id, subjectId, gradeId: grade.id, termId: id.term, week, title },
    });
  id.t1 = (await topic(1, "Integers")).id;
  id.t2 = (await topic(2, "Exponents")).id;
  id.t3 = (await topic(3, "Algebraic expressions")).id;
  id.otherSubject = (await topic(1, "Matter", id.science)).id;
});

describe("today's lessons", () => {
  it("lists the teacher's own lessons for today with this week's uncovered topics", async () => {
    const today = await getTodaysLessons(teacher.session, MONDAY_WEEK_2);
    expect(today.date).toBe("2027-01-18");
    expect(today.week).toBe(2);
    expect(today.lessons.map((l) => l.id)).toEqual([id.slot]);
    expect(today.lessons[0].record).toBeNull();
    // All uncovered topics in plan order, including later weeks (a class may be ahead).
    expect(today.lessons[0].topics.map((t) => t.id)).toEqual([id.t1, id.t2, id.t3]);
  });

  it("uses the school's timezone for today", async () => {
    // 23:30 UTC Sunday is 01:30 Monday in Johannesburg.
    const today = await getTodaysLessons(teacher.session, new Date("2027-01-17T23:30:00Z"));
    expect(today.date).toBe("2027-01-18");
    expect(today.lessons).toHaveLength(1);
  });

  it("is empty for another teacher, on other days and outside a term", async () => {
    expect((await getTodaysLessons(teacher2.session, MONDAY_WEEK_2)).lessons).toEqual([]);
    expect((await getTodaysLessons(teacher.session, TUESDAY_WEEK_2)).lessons).toEqual([]);
    const holiday = await getTodaysLessons(teacher.session, new Date("2027-04-05T08:00:00Z"));
    expect(holiday.term).toBeNull();
  });
});

describe("marking a lesson", () => {
  it("marks done with a topic, audited, and the topic leaves the list", async () => {
    const record = await markLesson(
      teacher.session,
      { slotId: id.slot, status: "done", topicId: id.t1 },
      MONDAY_WEEK_2,
    );
    expect(record).toMatchObject({ status: "done", topicId: id.t1, reason: null });
    expect(record.recordedByMembershipId).toBe(teacher.session.membershipId);

    const rows = await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, resourceType: "LessonRecord", resourceId: record.id },
    });
    expect(rows.map((r) => r.action)).toEqual(["lessonRecord.create"]);

    const [lesson] = (await getTodaysLessons(teacher.session, MONDAY_WEEK_2)).lessons;
    expect(lesson.record?.topic?.id).toBe(id.t1);
    expect(lesson.topics.map((t) => t.id)).toEqual([id.t2, id.t3]);
  });

  it("re-marking the same day replaces the record and audits before/after", async () => {
    const record = await markLesson(
      teacher.session,
      {
        slotId: id.slot,
        status: "not_done",
        reason: "load_shedding",
        recoveryDate: "2027-01-20",
      },
      MONDAY_WEEK_2,
    );
    expect(record).toMatchObject({ status: "not_done", topicId: null, reason: "load_shedding" });
    expect(await prisma.lessonRecord.count({ where: { slotId: id.slot } })).toBe(1);
    const update = await prisma.auditLog.findFirstOrThrow({
      where: { resourceId: record.id, action: "lessonRecord.update" },
    });
    expect(update.before).toMatchObject({ status: "done" });
    expect(update.after).toMatchObject({ status: "not_done" });
  });

  it("requires a recovery date after today, and a note for 'other'", async () => {
    const notDone = { slotId: id.slot, status: "not_done" as const };
    await expect(
      markLesson(
        teacher.session,
        { ...notDone, reason: "absent", recoveryDate: "2027-01-18" },
        MONDAY_WEEK_2,
      ),
    ).rejects.toThrow(/after today/);
    await expect(
      markLesson(
        teacher.session,
        { ...notDone, reason: "other", recoveryDate: "2027-01-19" },
        MONDAY_WEEK_2,
      ),
    ).rejects.toThrow(/what happened/);
  });

  it("only on the lesson's own day", async () => {
    await expect(
      markLesson(teacher.session, { slotId: id.slot, status: "done" }, TUESDAY_WEEK_2),
    ).rejects.toThrow(/isn't on your timetable today/);
  });

  it("rejects a topic from another subject", async () => {
    await expect(
      markLesson(
        teacher.session,
        { slotId: id.slot, status: "done", topicId: id.otherSubject },
        MONDAY_WEEK_2,
      ),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("only by the lesson's own teacher, never the HOD, never another school", async () => {
    const done = { slotId: id.slot, status: "done" as const };
    await expect(markLesson(teacher2.session, done, MONDAY_WEEK_2)).rejects.toThrow(/FORBIDDEN/);
    await expect(markLesson(hod.session, done, MONDAY_WEEK_2)).rejects.toThrow(/FORBIDDEN/);
    await expect(markLesson(A.session, done, MONDAY_WEEK_2)).rejects.toThrow(/FORBIDDEN/);
    await expect(markLesson(B.session, done, MONDAY_WEEK_2)).rejects.toThrow(/NOT_FOUND/);
  });
});
