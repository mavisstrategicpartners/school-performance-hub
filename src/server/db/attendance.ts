import "server-only";

import type { z } from "zod";

import { dbDate, weekdayOf } from "@/lib/dates";
import { attendanceInput, missedWorkInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class AttendanceRuleError extends Error {}

// The two week-8 risk indicators: the daily class register and missed work (mvp-plan week 8).
// Recording either isn't in the signed matrix; provisionally the class's own teachers do it
// (can(): attendance, missedWork). Reading them goes through learnerRisk (src/server/db/risk.ts).

// Classes the signed-in member teaches, for choosing a register to take.
export async function listRegisterClasses(session: SessionContext) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (actor.kind === "platform") throw new ForbiddenError("take attendance");
  return prisma.class.findMany({
    where: { schoolId, id: { in: [...actor.classIds] }, archivedAt: null },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

async function schoolDay(schoolId: string, now: Date) {
  const date = await schoolToday(schoolId, now);
  const term = await prisma.term.findFirst({
    where: { schoolId, startDate: { lte: dbDate(date) }, endDate: { gte: dbDate(date) } },
    select: { id: true, name: true, academicYear: true },
  });
  return { date, term, open: !!term && weekdayOf(date) !== null };
}

// Today's register for one class the member teaches: every learner with today's mark, if taken.
export async function getRegister(session: SessionContext, classId: string, now = new Date()) {
  const { schoolId } = tenant(session);
  const cls = await prisma.class.findFirst({
    where: { id: classId, schoolId, archivedAt: null },
    select: { id: true, name: true },
  });
  if (!cls) throw new NotFoundError("class");
  await authorize(session, "create", { type: "attendance", classId: cls.id });
  const { date, term, open } = await schoolDay(schoolId, now);
  const learners = await prisma.learnerProfile.findMany({
    where: { schoolId, classId: cls.id, archivedAt: null },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      attendance: { where: { date: dbDate(date) }, select: { status: true } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  return {
    date,
    term,
    open,
    class: cls,
    taken: learners.some((l) => l.attendance.length > 0),
    learners: learners.map(({ attendance, ...l }) => ({
      ...l,
      status: attendance[0]?.status ?? null,
    })),
  };
}

export type RegisterLearner = Awaited<ReturnType<typeof getRegister>>["learners"][number];

// Save today's register for a class. Retaking it replaces each learner's mark; every new or
// changed mark is audited (attendance.create / attendance.update, with before and after).
export async function saveRegister(
  session: SessionContext,
  input: z.input<typeof attendanceInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = attendanceInput.parse(input);
  await authorize(session, "create", { type: "attendance", classId: data.classId });
  const recordedByMembershipId = session.membershipId!; // authorize() refused anyone without one
  const { date, open } = await schoolDay(schoolId, now);
  if (!open) throw new AttendanceRuleError("There's no school day to take a register for today.");

  const learnerIds = data.entries.map((e) => e.learnerId);
  const inClass = await prisma.learnerProfile.count({
    where: { schoolId, classId: data.classId, archivedAt: null, id: { in: learnerIds } },
  });
  if (inClass !== new Set(learnerIds).size) throw new NotFoundError("learner in this class");

  return prisma.$transaction(async (tx) => {
    let changed = 0;
    for (const entry of data.entries) {
      const key = { schoolId, learnerId: entry.learnerId, date: dbDate(date) };
      const before = await tx.attendanceRecord.findUnique({
        where: { schoolId_learnerId_date: key },
      });
      if (before?.status === entry.status) continue;
      const after = await tx.attendanceRecord.upsert({
        where: { schoolId_learnerId_date: key },
        create: { ...key, status: entry.status, recordedByMembershipId, createdAt: now },
        update: { status: entry.status, recordedByMembershipId },
      });
      await audit(
        {
          session,
          action: before ? "attendance.update" : "attendance.create",
          resource: { type: "AttendanceRecord", id: after.id },
          before,
          after,
        },
        tx,
      );
      changed++;
    }
    return { date, changed };
  });
}

// Log a piece of work a learner didn't hand in, for a class-subject the member teaches.
export async function recordMissedWork(
  session: SessionContext,
  input: z.input<typeof missedWorkInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = missedWorkInput.parse(input);
  const [classSubject, learner] = await Promise.all([
    prisma.classSubject.findFirst({
      where: { id: data.classSubjectId, schoolId, archivedAt: null },
      select: { id: true, classId: true, teacherMembershipId: true },
    }),
    prisma.learnerProfile.findFirst({
      where: { id: data.learnerId, schoolId, archivedAt: null },
      select: { id: true, classId: true },
    }),
  ]);
  if (!classSubject) throw new NotFoundError("subject");
  if (!learner) throw new NotFoundError("learner");
  await authorize(session, "create", {
    type: "missedWork",
    classId: classSubject.classId,
    teacherMembershipId: classSubject.teacherMembershipId ?? "",
  });
  if (learner.classId !== classSubject.classId) {
    throw new AttendanceRuleError("That learner isn't in this class.");
  }
  if (data.dueDate > (await schoolToday(schoolId, now))) {
    throw new AttendanceRuleError("Log missed work once it was due: the due date can't be later.");
  }
  return prisma.$transaction(async (tx) => {
    const work = await tx.missedWork.create({
      data: {
        schoolId,
        learnerId: learner.id,
        classSubjectId: classSubject.id,
        title: data.title,
        dueDate: dbDate(data.dueDate),
        recordedByMembershipId: session.membershipId!,
        createdAt: now,
      },
    });
    await audit(
      {
        session,
        action: "missedWork.create",
        resource: { type: "MissedWork", id: work.id },
        after: work,
      },
      tx,
    );
    return work;
  });
}

// Mark missed work as dealt with (handed in late, or excused). It stops counting towards risk.
export async function resolveMissedWork(session: SessionContext, id: string, now = new Date()) {
  const { schoolId } = tenant(session);
  const work = await prisma.missedWork.findFirst({
    where: { id, schoolId },
    select: { classSubject: { select: { classId: true, teacherMembershipId: true } } },
  });
  if (!work) throw new NotFoundError("missed work");
  await authorize(session, "update", {
    type: "missedWork",
    classId: work.classSubject.classId,
    teacherMembershipId: work.classSubject.teacherMembershipId ?? "",
  });
  return prisma.$transaction(async (tx) => {
    const before = await tx.missedWork.findUniqueOrThrow({ where: { id } });
    if (before.resolvedAt) throw new AttendanceRuleError("That work is already resolved.");
    const after = await tx.missedWork.update({ where: { id }, data: { resolvedAt: now } });
    await audit(
      {
        session,
        action: "missedWork.resolve",
        resource: { type: "MissedWork", id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
