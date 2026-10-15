import "server-only";

import type { z } from "zod";

import { slotInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { assertInSchool, assertSchoolMember } from "./links";
import { NotFoundError, tenant } from "./tenant";
import type { Db } from "./types";

const TEACHING_ROLES = ["teacher", "hod", "principal"] as const;

export class SlotConflictError extends Error {
  constructor(public readonly who: "class" | "teacher") {
    super(`SLOT_CONFLICT: ${who}`);
  }
}

export class SlotRuleError extends Error {}

type SlotData = z.output<typeof slotInput>;

// Business rules checked before the write. The two unique constraints on TimetableSlot are the
// backstop for races; these checks give a clear message in the normal case.
async function validateSlot(db: Db, schoolId: string, data: SlotData, excludeId?: string) {
  await assertInSchool(db, "term", schoolId, data.termId);
  await assertInSchool(db, "class", schoolId, data.classId);
  await assertInSchool(db, "subject", schoolId, data.subjectId);
  await assertInSchool(db, "period", schoolId, data.periodId);

  const period = await db.timetablePeriod.findFirstOrThrow({
    where: { id: data.periodId, schoolId },
  });
  if (!period.isTeaching) throw new SlotRuleError(`${period.name} is not a teaching period`);

  const assigned = await db.classSubject.count({
    where: { schoolId, classId: data.classId, subjectId: data.subjectId, archivedAt: null },
  });
  if (!assigned)
    throw new SlotRuleError("That subject is not assigned to this class (see Teaching)");

  await assertSchoolMember(db, schoolId, data.teacherMembershipId, TEACHING_ROLES, "Teacher");

  const sameTime = {
    schoolId,
    termId: data.termId,
    day: data.day,
    periodId: data.periodId,
    NOT: excludeId ? { id: excludeId } : undefined,
  };
  if (await db.timetableSlot.count({ where: { ...sameTime, classId: data.classId } })) {
    throw new SlotConflictError("class");
  }
  if (
    await db.timetableSlot.count({
      where: { ...sameTime, teacherMembershipId: data.teacherMembershipId },
    })
  ) {
    throw new SlotConflictError("teacher");
  }
}

export async function createSlot(session: SessionContext, input: z.input<typeof slotInput>) {
  const { schoolId } = tenant(session);
  const data = slotInput.parse(input);
  await authorize(session, "update", { type: "timetable", classId: data.classId });
  return prisma.$transaction(async (tx) => {
    await validateSlot(tx, schoolId, data);
    const slot = await tx.timetableSlot.create({ data: { ...data, schoolId } });
    await audit(
      {
        session,
        action: "timetableSlot.create",
        resource: { type: "TimetableSlot", id: slot.id },
        after: slot,
      },
      tx,
    );
    return slot;
  });
}

// Move a lesson or change its teacher/subject.
export async function updateSlot(
  session: SessionContext,
  id: string,
  input: z.input<typeof slotInput>,
) {
  const { schoolId } = tenant(session);
  const data = slotInput.parse(input);
  await authorize(session, "update", { type: "timetable", classId: data.classId });
  return prisma.$transaction(async (tx) => {
    const before = await tx.timetableSlot.findFirst({ where: { id, schoolId } });
    if (!before) throw new NotFoundError("timetable slot");
    await validateSlot(tx, schoolId, data, before.id);
    const after = await tx.timetableSlot.update({ where: { id: before.id }, data });
    await audit(
      {
        session,
        action: "timetableSlot.update",
        resource: { type: "TimetableSlot", id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

const slotView = {
  id: true,
  day: true,
  classId: true,
  subjectId: true,
  teacherMembershipId: true,
  period: { select: { id: true, name: true, sortOrder: true, startTime: true, endTime: true } },
  subject: { select: { id: true, name: true, code: true } },
  class: { select: { id: true, name: true } },
  teacher: { select: { id: true, user: { select: { name: true } } } },
} as const;

const slotOrder = [{ day: "asc" as const }, { period: { sortOrder: "asc" as const } }];

// A class's week. Staff read any class (G-16); a learner only their own class; a parent only a
// linked child's class.
export async function getTimetableForClass(
  session: SessionContext,
  classId: string,
  termId: string,
) {
  const { schoolId } = tenant(session);
  await assertInSchool(prisma, "class", schoolId, classId);
  await assertInSchool(prisma, "term", schoolId, termId);
  await authorize(session, "read", { type: "timetable", classId });
  return prisma.timetableSlot.findMany({
    where: { schoolId, termId, classId },
    select: slotView,
    orderBy: slotOrder,
  });
}

// A teacher's week. Staff read any teacher's timetable (G-16); learners and parents cannot.
export async function getTimetableForTeacher(
  session: SessionContext,
  teacherMembershipId: string,
  termId: string,
) {
  const { schoolId } = tenant(session);
  const teacher = await prisma.membership.count({ where: { id: teacherMembershipId, schoolId } });
  if (!teacher) throw new NotFoundError("teacher");
  await assertInSchool(prisma, "term", schoolId, termId);
  await authorize(session, "read", { type: "timetable" });
  return prisma.timetableSlot.findMany({
    where: { schoolId, termId, teacherMembershipId },
    select: slotView,
    orderBy: slotOrder,
  });
}

export type TimetableEntry = Awaited<ReturnType<typeof getTimetableForClass>>[number];
