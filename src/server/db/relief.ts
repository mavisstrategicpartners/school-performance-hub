import "server-only";

import type { z } from "zod";

import { dbDate, isoDate, weekdayOf } from "@/lib/dates";
import type { Weekday } from "@/lib/validation";
import { reliefAssignInput, staffStatusInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";
import {
  type DayRelief,
  type DaySlot,
  type StaffAvailability,
  type StaffMember,
  isAway,
  lessonsNeedingCover,
  suggestFreeTeachers,
} from "@/server/services/relief";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class ReliefRuleError extends Error {}

type Db = Pick<typeof prisma, "timetableSlot" | "staffStatus" | "reliefAssignment" | "membership">;

const STAFF_ROLES = ["teacher", "hod", "principal", "admin"] as const;

// One school day's facts for the relief rules: every timetabled lesson, today's statuses, today's
// relief assignments and the school's active staff with what they teach.
async function loadDay(db: Db, schoolId: string, termId: string, day: Weekday, date: string) {
  const [slots, statuses, reliefs, members] = await Promise.all([
    db.timetableSlot.findMany({
      where: { schoolId, termId, day },
      select: {
        id: true,
        periodId: true,
        teacherMembershipId: true,
        subjectId: true,
        period: { select: { name: true, startTime: true, endTime: true, sortOrder: true } },
        subject: { select: { name: true, departmentId: true } },
        class: { select: { name: true } },
        teacher: { select: { user: { select: { name: true } } } },
      },
    }),
    db.staffStatus.findMany({
      where: { schoolId, date: dbDate(date) },
      select: {
        membershipId: true,
        status: true,
        note: true,
        member: { select: { role: true, user: { select: { name: true } } } },
      },
    }),
    db.reliefAssignment.findMany({
      where: { schoolId, date: dbDate(date) },
      select: {
        id: true,
        slotId: true,
        periodId: true,
        reliefMembershipId: true,
        status: true,
        relief: { select: { user: { select: { name: true } } } },
        assignedBy: { select: { user: { select: { name: true } } } },
      },
    }),
    db.membership.findMany({
      where: { schoolId, status: "active", role: { in: [...STAFF_ROLES] } },
      select: {
        id: true,
        role: true,
        user: { select: { name: true } },
        classSubjects: {
          where: { archivedAt: null },
          select: { subjectId: true, subject: { select: { departmentId: true } } },
        },
      },
    }),
  ]);
  const daySlots: (DaySlot & (typeof slots)[number])[] = slots.map((s) => ({
    ...s,
    departmentId: s.subject.departmentId,
  }));
  const staff: StaffMember[] = members.map((m) => ({
    membershipId: m.id,
    name: m.user.name,
    role: m.role,
    subjectIds: [...new Set(m.classSubjects.map((c) => c.subjectId))],
    departmentIds: [...new Set(m.classSubjects.map((c) => c.subject.departmentId))],
  }));
  const statusOf = new Map(
    statuses.map((s) => [s.membershipId, s.status as StaffAvailability] as const),
  );
  const dayReliefs: (DayRelief & (typeof reliefs)[number])[] = reliefs;
  return { daySlots, statuses, statusOf, reliefs: dayReliefs, staff, members };
}

async function today(schoolId: string, now: Date) {
  const date = await schoolToday(schoolId, now);
  const day = weekdayOf(date);
  const term = await prisma.term.findFirst({
    where: { schoolId, startDate: { lte: dbDate(date) }, endDate: { gte: dbDate(date) } },
  });
  return { date, day, term };
}

// Today's relief board: lessons whose teacher is on approved leave or duty, uncovered first, with
// suggested free teachers for those the viewer may assign. Visible to the Principal and Admin for
// the whole school and to an HOD for their departments (can(): relief.read). Assign: HOD (own
// department) or Principal (relief.create). Confirm / decline: the Admin (relief.approve).
// The Principal and Admin also see and record today's staff statuses (staffStatus.create, G-02).
export async function getReliefBoard(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  const allowed = (action: "read" | "create" | "approve", departmentId: string) =>
    can(actor, action, { type: "relief", schoolId, departmentId });
  const headed = actor.kind === "platform" ? [] : actor.departmentIds;
  if (!allowed("read", "") && !headed.some((d) => allowed("read", d))) {
    throw new ForbiddenError("read relief");
  }
  const canRecordStatus = can(actor, "create", {
    type: "staffStatus",
    schoolId,
    membershipId: "",
    departmentIds: [],
  });

  const { date, day, term } = await today(schoolId, now);
  const empty = { date, term, canRecordStatus, lessons: [], statuses: [], staff: [] };
  if (!day || !term) return empty;

  const { daySlots, statuses, statusOf, reliefs, staff, members } = await loadDay(
    prisma,
    schoolId,
    term.id,
    day,
    date,
  );
  const COVER_ORDER = { uncovered: 0, pending: 1, covered: 2 } as const;
  const lessons = lessonsNeedingCover({ slots: daySlots, statusOf, reliefs })
    .filter(({ slot }) => allowed("read", slot.departmentId))
    .map(({ slot, relief, cover }) => {
      const canAssign = cover === "uncovered" && allowed("create", slot.departmentId);
      return {
        id: slot.id,
        period: slot.period,
        className: slot.class.name,
        subjectName: slot.subject.name,
        teacherName: slot.teacher.user.name,
        teacherStatus: statusOf.get(slot.teacherMembershipId)!,
        cover,
        relief: relief && {
          id: relief.id,
          name: relief.relief.user.name,
          assignedBy: relief.assignedBy.user.name,
        },
        canAssign,
        canConfirm: cover === "pending" && allowed("approve", slot.departmentId),
        suggestions: canAssign
          ? suggestFreeTeachers({ slot, staff, statusOf, daySlots, reliefs })
          : [],
      };
    })
    .sort(
      (a, b) =>
        COVER_ORDER[a.cover] - COVER_ORDER[b.cover] ||
        a.period.sortOrder - b.period.sortOrder ||
        a.className.localeCompare(b.className),
    );

  return {
    ...empty,
    lessons,
    // Staff statuses are for the people who record them (G-02); HODs see the lessons only.
    statuses: canRecordStatus
      ? statuses
          .filter((s) => s.status !== "present")
          .map((s) => ({
            membershipId: s.membershipId,
            name: s.member.user.name,
            status: s.status as StaffAvailability,
            note: s.note,
          }))
          .sort((a, b) => a.name.localeCompare(b.name))
      : [],
    staff: canRecordStatus
      ? members
          .filter((m) => m.role !== "admin")
          .map((m) => ({ membershipId: m.id, name: m.user.name, role: m.role }))
          .sort((a, b) => a.name.localeCompare(b.name))
      : [],
  };
}

export type ReliefLesson = Awaited<ReturnType<typeof getReliefBoard>>["lessons"][number];

// Record a staff member's status for today (G-02: Admin office or Principal). Recording again the
// same day replaces it, audited as an update with before/after.
export async function setStaffStatus(
  session: SessionContext,
  input: z.input<typeof staffStatusInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = staffStatusInput.parse(input);
  const member = await prisma.membership.findFirst({
    where: {
      id: data.membershipId,
      schoolId,
      status: "active",
      role: { in: [...STAFF_ROLES] },
    },
    select: { id: true },
  });
  if (!member) throw new NotFoundError("staff member");
  await authorize(session, "create", {
    type: "staffStatus",
    membershipId: member.id,
    departmentIds: [],
  });
  const recordedByMembershipId = session.membershipId!; // authorize() refused anyone without one

  const date = await schoolToday(schoolId, now);
  const key = { schoolId, membershipId: member.id, date: dbDate(date) };
  const fields = { status: data.status, note: data.note, recordedByMembershipId };
  return prisma.$transaction(async (tx) => {
    const before = await tx.staffStatus.findUnique({
      where: { schoolId_membershipId_date: key },
    });
    const after = await tx.staffStatus.upsert({
      where: { schoolId_membershipId_date: key },
      create: { ...key, ...fields, createdAt: now },
      update: fields,
    });
    await audit(
      {
        session,
        action: before ? "staffStatus.update" : "staffStatus.create",
        resource: { type: "StaffStatus", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// Assign a relief teacher to one of today's lessons whose teacher is away. HOD (own department) or
// Principal; the Admin confirms it afterwards. The relief teacher must be one of the suggested free
// teachers, re-checked inside the transaction; the database refuses a second relief for the
// lesson or the relief teacher in two places in one period.
export async function assignRelief(
  session: SessionContext,
  input: z.input<typeof reliefAssignInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = reliefAssignInput.parse(input);
  const slot = await prisma.timetableSlot.findFirst({
    where: { id: data.slotId, schoolId },
    select: {
      id: true,
      day: true,
      termId: true,
      term: { select: { startDate: true, endDate: true } },
      subject: { select: { departmentId: true } },
    },
  });
  if (!slot) throw new NotFoundError("lesson");
  await authorize(session, "create", { type: "relief", departmentId: slot.subject.departmentId });
  const assignedByMembershipId = session.membershipId!; // authorize() refused anyone without one

  const date = await schoolToday(schoolId, now);
  const inTerm = date >= isoDate(slot.term.startDate) && date <= isoDate(slot.term.endDate);
  if (!inTerm || weekdayOf(date) !== slot.day) {
    throw new ReliefRuleError("That lesson isn't on the timetable today.");
  }

  return prisma.$transaction(async (tx) => {
    const day = await loadDay(tx, schoolId, slot.termId, slot.day, date);
    const lesson = day.daySlots.find((s) => s.id === slot.id)!;
    if (!isAway(day.statusOf.get(lesson.teacherMembershipId))) {
      throw new ReliefRuleError(`${lesson.teacher.user.name} isn't on leave or duty today.`);
    }
    if (day.reliefs.some((r) => r.slotId === slot.id)) {
      throw new ReliefRuleError("This lesson already has relief assigned.");
    }
    const free = suggestFreeTeachers({
      slot: lesson,
      staff: day.staff,
      statusOf: day.statusOf,
      daySlots: day.daySlots,
      reliefs: day.reliefs,
    });
    if (!free.some((f) => f.membershipId === data.reliefMembershipId)) {
      throw new ReliefRuleError("That teacher isn't free in this period. Choose another.");
    }
    const relief = await tx.reliefAssignment.create({
      data: {
        schoolId,
        date: dbDate(date),
        slotId: slot.id,
        periodId: lesson.periodId,
        absentMembershipId: lesson.teacherMembershipId,
        reliefMembershipId: data.reliefMembershipId,
        assignedByMembershipId,
        createdAt: now,
      },
    });
    await audit(
      {
        session,
        action: "relief.assign",
        resource: { type: "ReliefAssignment", id: relief.id },
        after: relief,
      },
      tx,
    );
    return relief;
  });
}

async function pendingRelief(session: SessionContext, id: string, now: Date) {
  const { schoolId } = tenant(session);
  const relief = await prisma.reliefAssignment.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      status: true,
      date: true,
      slot: { select: { subject: { select: { departmentId: true } } } },
    },
  });
  if (!relief) throw new NotFoundError("relief assignment");
  await authorize(session, "approve", {
    type: "relief",
    departmentId: relief.slot.subject.departmentId,
  });
  if (relief.status !== "pending") throw new ReliefRuleError("That relief is already confirmed.");
  if (isoDate(relief.date) !== (await schoolToday(schoolId, now))) {
    throw new ReliefRuleError("Only today's relief can be confirmed or declined.");
  }
  return relief;
}

// The Admin confirms a pending relief (role matrix v1.0: confirms, never initiates). Only then does
// the lesson appear on the relief teacher's "Today's lessons".
export async function confirmRelief(session: SessionContext, id: string, now = new Date()) {
  await pendingRelief(session, id, now);
  return prisma.$transaction(async (tx) => {
    const before = await tx.reliefAssignment.findUniqueOrThrow({ where: { id } });
    const after = await tx.reliefAssignment.update({
      where: { id },
      data: {
        status: "confirmed",
        confirmedByMembershipId: session.membershipId!,
        confirmedAt: new Date(),
      },
    });
    await audit(
      {
        session,
        action: "relief.confirm",
        resource: { type: "ReliefAssignment", id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// The Admin declines a pending relief: it is removed (the audit row keeps it) and the lesson is
// uncovered again, so the HOD or Principal can assign someone else.
export async function declineRelief(session: SessionContext, id: string, now = new Date()) {
  await pendingRelief(session, id, now);
  return prisma.$transaction(async (tx) => {
    const before = await tx.reliefAssignment.findUniqueOrThrow({ where: { id } });
    await tx.reliefAssignment.delete({ where: { id } });
    await audit(
      {
        session,
        action: "relief.decline",
        resource: { type: "ReliefAssignment", id },
        before,
      },
      tx,
    );
    return before;
  });
}
