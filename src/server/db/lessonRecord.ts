import "server-only";

import type { z } from "zod";

import { dbDate, isoDate, localDate, termWeek, weekdayOf } from "@/lib/dates";
import type { Role } from "@/lib/roles";
import { lessonRecordInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class LessonRuleError extends Error {}

// "Today" is always the school's calendar date (School.timezone), never the server's.
const TEACHING_ROLES: readonly Role[] = ["teacher", "hod", "principal"];

export async function schoolToday(schoolId: string, now: Date) {
  const { timezone } = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { timezone: true },
  });
  return localDate(timezone, now);
}

const recordView = {
  id: true,
  status: true,
  reason: true,
  reasonNote: true,
  recoveryDate: true,
  topic: { select: { id: true, title: true, week: true } },
  updatedAt: true,
} as const;

// The signed-in member's own lessons today, with any record already made and, for each lesson,
// the term's topics the class hasn't covered yet, in plan order (to pick from when marking done;
// a class that is ahead can move on to later weeks).
// Empty on weekends and outside a term. Includes lessons they cover as confirmed relief today.
export async function getTodaysLessons(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const membershipId = session.membershipId;
  if (!membershipId) throw new ForbiddenError("no membership in this school");
  // The teaching view only: a parent, learner or the Admin gets nothing, not even the term.
  if (!session.role || !TEACHING_ROLES.includes(session.role)) {
    throw new ForbiddenError("read todays lessons");
  }

  const date = await schoolToday(schoolId, now);
  const day = weekdayOf(date);
  const term = await prisma.term.findFirst({
    where: { schoolId, startDate: { lte: dbDate(date) }, endDate: { gte: dbDate(date) } },
  });
  if (!day || !term) return { date, term, week: null, lessons: [] };
  const week = termWeek(term.startDate, date);

  const slots = await prisma.timetableSlot.findMany({
    where: {
      schoolId,
      termId: term.id,
      day,
      OR: [
        { teacherMembershipId: membershipId },
        // Confirmed relief for today (week 6): the Admin has confirmed it.
        {
          reliefs: {
            some: { date: dbDate(date), reliefMembershipId: membershipId, status: "confirmed" },
          },
        },
      ],
    },
    select: {
      id: true,
      classId: true,
      teacherMembershipId: true,
      teacher: { select: { user: { select: { name: true } } } },
      subjectId: true,
      period: { select: { name: true, startTime: true, endTime: true } },
      subject: { select: { name: true, departmentId: true } },
      class: { select: { name: true, gradeId: true } },
      lessonRecords: { where: { date: dbDate(date) }, select: recordView },
      missedCases: { where: { date: dbDate(date) }, select: { id: true } },
    },
    orderBy: { period: { sortOrder: "asc" } },
  });

  // One check per department taught today (usually one or two), not per lesson.
  const departmentIds = [...new Set(slots.map((s) => s.subject.departmentId))];
  await Promise.all(
    departmentIds.flatMap((departmentId) => [
      authorize(session, "read", {
        type: "lessonRecord",
        teacherMembershipId: membershipId,
        reliefMembershipId: membershipId,
        departmentId,
      }),
      authorize(session, "read", { type: "curriculumTopic", departmentId }),
    ]),
  );

  const [topics, covered] = slots.length
    ? await Promise.all([
        prisma.curriculumTopic.findMany({
          where: {
            schoolId,
            termId: term.id,
            archivedAt: null,
            OR: slots.map((s) => ({ subjectId: s.subjectId, gradeId: s.class.gradeId })),
          },
          select: { id: true, title: true, week: true, subjectId: true, gradeId: true },
          orderBy: [{ week: "asc" }, { sortOrder: "asc" }],
        }),
        prisma.lessonRecord.findMany({
          where: {
            schoolId,
            status: "done",
            topicId: { not: null },
            slot: { termId: term.id, classId: { in: slots.map((s) => s.classId) } },
          },
          select: { topicId: true, slot: { select: { classId: true } } },
        }),
      ])
    : [[], []];
  const coveredKey = new Set(covered.map((c) => `${c.slot.classId}|${c.topicId}`));

  return {
    date,
    term,
    week,
    lessons: slots.map(({ lessonRecords, missedCases, teacher, teacherMembershipId, ...slot }) => ({
      ...slot,
      // Covering for an absent colleague: whose lesson it is.
      reliefFor: teacherMembershipId === membershipId ? null : teacher.user.name,
      record: lessonRecords[0] ?? null,
      // Learners reported it (week 7): a marked record now changes only through verification.
      reported: missedCases.length > 0,
      topics: topics
        .filter((t) => t.subjectId === slot.subjectId && t.gradeId === slot.class.gradeId)
        .filter((t) => !coveredKey.has(`${slot.classId}|${t.id}`))
        .map(({ id, title, week }) => ({ id, title, week })),
    })),
  };
}

export type TodaysLesson = Awaited<ReturnType<typeof getTodaysLessons>>["lessons"][number];

// Mark one of today's lessons done or not done. Marking again the same day replaces the record
// (audited as an update with before/after), unless learners have reported the lesson. Only the lesson's own teacher, or today's confirmed
// relief teacher, may mark it (can(): lessonRecord.update), only for today, never in support mode.
export async function markLesson(
  session: SessionContext,
  input: z.input<typeof lessonRecordInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = lessonRecordInput.parse(input);

  const slot = await prisma.timetableSlot.findFirst({
    where: { id: data.slotId, schoolId },
    select: {
      id: true,
      day: true,
      termId: true,
      subjectId: true,
      teacherMembershipId: true,
      class: { select: { gradeId: true } },
      subject: { select: { departmentId: true } },
      term: { select: { startDate: true, endDate: true } },
    },
  });
  if (!slot) throw new NotFoundError("lesson");
  const date = await schoolToday(schoolId, now);
  const relief = await prisma.reliefAssignment.findFirst({
    where: { schoolId, slotId: slot.id, date: dbDate(date), status: "confirmed" },
    select: { reliefMembershipId: true },
  });
  await authorize(session, "update", {
    type: "lessonRecord",
    teacherMembershipId: slot.teacherMembershipId,
    reliefMembershipId: relief?.reliefMembershipId,
    departmentId: slot.subject.departmentId,
  });
  const recordedByMembershipId = session.membershipId!; // authorize() refused anyone without one

  const inTerm = date >= isoDate(slot.term.startDate) && date <= isoDate(slot.term.endDate);
  if (!inTerm || weekdayOf(date) !== slot.day) {
    throw new LessonRuleError("That lesson isn't on your timetable today.");
  }

  let fields;
  if (data.status === "done") {
    if (data.topicId) {
      const topic = await prisma.curriculumTopic.count({
        where: {
          id: data.topicId,
          schoolId,
          archivedAt: null,
          termId: slot.termId,
          subjectId: slot.subjectId,
          gradeId: slot.class.gradeId,
        },
      });
      if (!topic) throw new NotFoundError("topic");
    }
    fields = {
      status: "done" as const,
      topicId: data.topicId ?? null,
      reason: null,
      reasonNote: null,
      recoveryDate: null,
    };
  } else {
    if (data.recoveryDate <= date) {
      throw new LessonRuleError("The recovery date must be after today.");
    }
    fields = {
      status: "not_done" as const,
      topicId: null,
      reason: data.reason,
      reasonNote: data.reasonNote ?? null,
      recoveryDate: dbDate(data.recoveryDate),
    };
  }

  const key = { schoolId, slotId: slot.id, date: dbDate(date) };
  return prisma.$transaction(async (tx) => {
    const before = await tx.lessonRecord.findUnique({ where: { schoolId_slotId_date: key } });
    // Standing rule 3: once learners have reported the lesson, a record the teacher already made
    // changes only through an upheld verification (src/server/db/missedLesson.ts).
    if (before && (await tx.missedLessonCase.count({ where: key }))) {
      throw new LessonRuleError(
        "Learners reported this lesson, so the record can only change through verification. Respond under Lesson reports.",
      );
    }
    const after = await tx.lessonRecord.upsert({
      where: { schoolId_slotId_date: key },
      create: { ...key, ...fields, recordedByMembershipId, createdAt: now },
      update: { ...fields, recordedByMembershipId },
    });
    await audit(
      {
        session,
        action: before ? "lessonRecord.update" : "lessonRecord.create",
        resource: { type: "LessonRecord", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
