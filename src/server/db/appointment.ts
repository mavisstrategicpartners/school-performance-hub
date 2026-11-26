import "server-only";

import type { z } from "zod";

import { addDays, dbDate, isoDate, localDate, localTime } from "@/lib/dates";
import {
  appointmentDecisionInput,
  appointmentInput,
  consultationSlotInput,
  meetingOutcomeInput,
  rescheduleInput,
} from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class AppointmentRuleError extends Error {}

// Consultation slots and appointments (mvp-plan week 9, role matrix v1.0 "Parent access"):
//   slots                  a Teacher, HOD or Principal offers their own (consultationSlot)
//   book, reschedule       a parent, with a teacher of a linked child (appointment.create/update)
//   confirm, decline       the staff member whose slot it is (appointment.approve)
//   cancel                 either side (appointment.update)
//   read                   the staff member, the booking parent's family, the Principal
// One live (requested or confirmed) appointment per slot: checked here and by a partial unique
// index. A reschedule cancels the old appointment and books the new slot in one transaction.
// After a confirmed meeting, its staff member records whether it took place and a short note.
// Emails go out from the dispatcher (src/server/db/notify.ts), never from here.

const LIVE = ["requested", "confirmed"] as const;

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "P2002";

// Today's date and time in the school's timezone.
async function schoolClock(schoolId: string, now: Date) {
  const { timezone } = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { timezone: true },
  });
  return { date: localDate(timezone, now), time: localTime(timezone, now) };
}

// Slots that haven't started yet.
const upcoming = ({ date, time }: { date: string; time: string }) => ({
  OR: [{ date: { gt: dbDate(date) } }, { date: dbDate(date), startTime: { gt: time } }],
});

const slotView = {
  id: true,
  date: true,
  startTime: true,
  endTime: true,
  location: true,
  staffMembershipId: true,
  staff: { select: { user: { select: { name: true } } } },
} as const;

type SlotRow = {
  date: Date;
  staff: { user: { name: string } };
};
const shapeSlot = <T extends SlotRow>({ date, staff, ...s }: T) => ({
  ...s,
  date: isoDate(date),
  staffName: staff.user.name,
});

// ─── Slots (staff) ─────────────────────────────────────────

export async function createSlot(
  session: SessionContext,
  input: z.input<typeof consultationSlotInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = consultationSlotInput.parse(input);
  const staffMembershipId = session.membershipId ?? "";
  await authorize(session, "create", { type: "consultationSlot", staffMembershipId });
  const clock = await schoolClock(schoolId, now);
  if (data.date < clock.date || (data.date === clock.date && data.startTime <= clock.time)) {
    throw new AppointmentRuleError("Offer a time that hasn't started yet.");
  }
  return prisma.$transaction(async (tx) => {
    const clash = await tx.consultationSlot.findFirst({
      where: {
        schoolId,
        staffMembershipId,
        archivedAt: null,
        date: dbDate(data.date),
        startTime: { lt: data.endTime },
        endTime: { gt: data.startTime },
      },
      select: { id: true },
    });
    if (clash) throw new AppointmentRuleError("You already offer a slot that overlaps this time.");
    const slot = await tx.consultationSlot.create({
      data: {
        schoolId,
        staffMembershipId,
        date: dbDate(data.date),
        startTime: data.startTime,
        endTime: data.endTime,
        location: data.location,
        createdAt: now,
      },
    });
    await audit(
      {
        session,
        action: "consultationSlot.create",
        resource: { type: "ConsultationSlot", id: slot.id },
        after: slot,
      },
      tx,
    );
    return slot;
  });
}

// Stop offering a slot. Not while someone has it booked: cancel or decline that first.
export async function archiveSlot(session: SessionContext, slotId: string, now = new Date()) {
  const { schoolId } = tenant(session);
  const slot = await prisma.consultationSlot.findFirst({
    where: { id: slotId, schoolId, archivedAt: null },
    select: { id: true, staffMembershipId: true },
  });
  if (!slot) throw new NotFoundError("slot");
  await authorize(session, "update", {
    type: "consultationSlot",
    staffMembershipId: slot.staffMembershipId,
  });
  return prisma.$transaction(async (tx) => {
    const live = await tx.appointment.count({
      where: { schoolId, slotId: slot.id, status: { in: [...LIVE] } },
    });
    if (live) throw new AppointmentRuleError("A parent has booked this slot. Cancel that first.");
    const before = await tx.consultationSlot.findUniqueOrThrow({ where: { id: slot.id } });
    const after = await tx.consultationSlot.update({
      where: { id: slot.id },
      data: { archivedAt: now },
    });
    await audit(
      {
        session,
        action: "consultationSlot.archive",
        resource: { type: "ConsultationSlot", id: slot.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

const appointmentView = {
  id: true,
  status: true,
  reason: true,
  note: true,
  createdAt: true,
  rescheduledFromId: true,
  learner: { select: { firstName: true, lastName: true, class: { select: { name: true } } } },
  parent: { select: { user: { select: { name: true } } } },
} as const;

// The member's own upcoming slots, each with its live booking (if any), soonest first.
export async function listMySlots(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const staffMembershipId = session.membershipId ?? "";
  await authorize(session, "read", { type: "consultationSlot", staffMembershipId });
  const clock = await schoolClock(schoolId, now);
  const slots = await prisma.consultationSlot.findMany({
    where: { schoolId, staffMembershipId, archivedAt: null, ...upcoming(clock) },
    select: {
      ...slotView,
      appointments: {
        where: { status: { in: [...LIVE] } },
        select: appointmentView,
      },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  return {
    today: clock.date,
    slots: slots.map(({ appointments, ...s }) => {
      const a = appointments[0];
      return {
        ...shapeSlot(s),
        booking: a
          ? {
              id: a.id,
              status: a.status,
              reason: a.reason,
              note: a.note,
              learnerName: `${a.learner.firstName} ${a.learner.lastName}`,
              className: a.learner.class.name,
              parentName: a.parent.user.name,
              rescheduled: !!a.rescheduledFromId,
            }
          : null,
      };
    }),
  };
}

export type MySlot = Awaited<ReturnType<typeof listMySlots>>["slots"][number];

// ─── Booking (parents) ─────────────────────────────────────

async function parentActor(session: SessionContext) {
  const actor = await loadActor(session);
  if (actor.kind === "platform" || actor.role !== "parent") {
    throw new ForbiddenError("create appointment");
  }
  return actor;
}

// For each linked child: the staff who teach them (with subjects) and their free upcoming slots.
export async function listBookingOptions(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const actor = await parentActor(session);
  const clock = await schoolClock(schoolId, now);
  const children = await prisma.learnerProfile.findMany({
    where: { schoolId, id: { in: [...actor.linkedLearnerIds] }, archivedAt: null },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      class: {
        select: {
          name: true,
          classSubjects: {
            where: { archivedAt: null, teacherMembershipId: { not: null } },
            select: {
              teacherMembershipId: true,
              subject: { select: { name: true } },
              teacher: { select: { user: { select: { name: true } } } },
            },
          },
        },
      },
    },
    orderBy: { firstName: "asc" },
  });
  const staffIds = [
    ...new Set(children.flatMap((c) => c.class.classSubjects.map((s) => s.teacherMembershipId!))),
  ];
  const free = await prisma.consultationSlot.findMany({
    where: {
      schoolId,
      staffMembershipId: { in: staffIds },
      archivedAt: null,
      ...upcoming(clock),
      appointments: { none: { status: { in: [...LIVE] } } },
    },
    select: slotView,
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  return children.map((c) => {
    const bySubject = new Map<string, { name: string; subjects: string[] }>();
    for (const s of c.class.classSubjects) {
      const t = bySubject.get(s.teacherMembershipId!) ?? {
        name: s.teacher!.user.name,
        subjects: [],
      };
      t.subjects.push(s.subject.name);
      bySubject.set(s.teacherMembershipId!, t);
    }
    return {
      id: c.id,
      name: `${c.firstName} ${c.lastName}`,
      className: c.class.name,
      teachers: [...bySubject.entries()]
        .map(([membershipId, t]) => ({
          membershipId,
          name: t.name,
          subjects: t.subjects.sort(),
          slots: free.filter((s) => s.staffMembershipId === membershipId).map(shapeSlot),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  });
}

export type BookingChild = Awaited<ReturnType<typeof listBookingOptions>>[number];

// A free, upcoming, offered slot (inside a transaction), or a clear refusal.
async function freeSlot(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  schoolId: string,
  slotId: string,
  clock: { date: string; time: string },
) {
  const slot = await tx.consultationSlot.findFirst({
    where: { id: slotId, schoolId, archivedAt: null },
    select: {
      id: true,
      staffMembershipId: true,
      date: true,
      startTime: true,
      appointments: { where: { status: { in: [...LIVE] } }, select: { id: true } },
    },
  });
  if (!slot) throw new NotFoundError("slot");
  const date = isoDate(slot.date);
  if (date < clock.date || (date === clock.date && slot.startTime <= clock.time)) {
    throw new AppointmentRuleError("That time has already passed.");
  }
  if (slot.appointments.length)
    throw new AppointmentRuleError("Someone has just booked that slot.");
  return slot;
}

export async function bookAppointment(
  session: SessionContext,
  input: z.input<typeof appointmentInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = appointmentInput.parse(input);
  const slot = await prisma.consultationSlot.findFirst({
    where: { id: data.slotId, schoolId, archivedAt: null },
    select: { staffMembershipId: true },
  });
  if (!slot) throw new NotFoundError("slot");
  await authorize(session, "create", {
    type: "appointment",
    learnerId: data.learnerId,
    staffMembershipId: slot.staffMembershipId,
  });
  const clock = await schoolClock(schoolId, now);
  try {
    return await prisma.$transaction(async (tx) => {
      await freeSlot(tx, schoolId, data.slotId, clock);
      const appointment = await tx.appointment.create({
        data: {
          schoolId,
          slotId: data.slotId,
          learnerId: data.learnerId,
          parentMembershipId: session.membershipId!,
          reason: data.reason,
          note: data.note,
          createdAt: now,
        },
      });
      await audit(
        {
          session,
          action: "appointment.request",
          resource: { type: "Appointment", id: appointment.id },
          after: appointment,
        },
        tx,
      );
      return appointment;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppointmentRuleError("Someone has just booked that slot.");
    }
    throw error;
  }
}

// An appointment with the facts can() needs.
async function loadAppointment(session: SessionContext, appointmentId: string) {
  const { schoolId } = tenant(session);
  const a = await prisma.appointment.findFirst({
    where: { id: appointmentId, schoolId },
    select: {
      id: true,
      status: true,
      learnerId: true,
      slotId: true,
      parent: { select: { userId: true } },
      slot: { select: { staffMembershipId: true, date: true, startTime: true } },
    },
  });
  if (!a) throw new NotFoundError("appointment");
  const resource = {
    type: "appointment",
    learnerId: a.learnerId,
    staffMembershipId: a.slot.staffMembershipId,
    bookedByUserId: a.parent.userId,
  } as const;
  return { schoolId, appointment: a, resource };
}

// The staff member confirms or declines a request.
export async function decideAppointment(
  session: SessionContext,
  input: z.input<typeof appointmentDecisionInput>,
  now = new Date(),
) {
  const data = appointmentDecisionInput.parse(input);
  const { appointment, resource } = await loadAppointment(session, data.appointmentId);
  await authorize(session, "approve", resource);
  if (appointment.status !== "requested") {
    throw new AppointmentRuleError("This request has already been answered.");
  }
  return prisma.$transaction(async (tx) => {
    const before = await tx.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
    const after = await tx.appointment.update({
      where: { id: appointment.id },
      data: { status: data.decision, decidedAt: now },
    });
    await audit(
      {
        session,
        action: data.decision === "confirmed" ? "appointment.confirm" : "appointment.decline",
        resource: { type: "Appointment", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// Either side cancels a live appointment; the slot is free again.
export async function cancelAppointment(
  session: SessionContext,
  appointmentId: string,
  now = new Date(),
) {
  const { appointment, resource } = await loadAppointment(session, appointmentId);
  await authorize(session, "update", resource);
  if (!(LIVE as readonly string[]).includes(appointment.status)) {
    throw new AppointmentRuleError("This appointment is no longer active.");
  }
  return prisma.$transaction(async (tx) => {
    const before = await tx.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
    const after = await tx.appointment.update({
      where: { id: appointment.id },
      data: {
        status: "cancelled",
        cancelledAt: now,
        cancelledByMembershipId: session.membershipId,
      },
    });
    await audit(
      {
        session,
        action: "appointment.cancel",
        resource: { type: "Appointment", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// Move a live appointment to another free slot of the same staff member. The parent's new booking
// waits for confirmation again; one the staff member moves is confirmed (they chose the time).
export async function rescheduleAppointment(
  session: SessionContext,
  input: z.input<typeof rescheduleInput>,
  now = new Date(),
) {
  const data = rescheduleInput.parse(input);
  const { schoolId, appointment, resource } = await loadAppointment(session, data.appointmentId);
  const actor = await authorize(session, "update", resource);
  if (!(LIVE as readonly string[]).includes(appointment.status)) {
    throw new AppointmentRuleError("This appointment is no longer active.");
  }
  if (data.slotId === appointment.slotId) {
    throw new AppointmentRuleError("Choose a different time.");
  }
  const byStaff = actor.kind !== "platform" && actor.membershipId === resource.staffMembershipId;
  const clock = await schoolClock(schoolId, now);
  try {
    return await prisma.$transaction(async (tx) => {
      const slot = await freeSlot(tx, schoolId, data.slotId, clock);
      if (slot.staffMembershipId !== resource.staffMembershipId) {
        throw new AppointmentRuleError("Choose another time with the same teacher.");
      }
      const before = await tx.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
      const cancelled = await tx.appointment.update({
        where: { id: before.id },
        data: {
          status: "cancelled",
          cancelledAt: now,
          cancelledByMembershipId: session.membershipId,
          // The new appointment's email covers the move; nobody is told about this cancellation.
          notifiedStatus: "cancelled",
        },
      });
      const moved = await tx.appointment.create({
        data: {
          schoolId,
          slotId: slot.id,
          learnerId: before.learnerId,
          parentMembershipId: before.parentMembershipId,
          reason: before.reason,
          note: before.note,
          status: byStaff ? "confirmed" : "requested",
          decidedAt: byStaff ? now : null,
          rescheduledFromId: before.id,
          createdAt: now,
        },
      });
      await audit(
        {
          session,
          action: "appointment.reschedule",
          resource: { type: "Appointment", id: before.id },
          before,
          after: cancelled,
          meta: { newAppointmentId: moved.id },
        },
        tx,
      );
      await audit(
        {
          session,
          action: "appointment.request",
          resource: { type: "Appointment", id: moved.id },
          after: moved,
          meta: { rescheduledFromId: before.id },
        },
        tx,
      );
      return moved;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppointmentRuleError("Someone has just booked that slot.");
    }
    throw error;
  }
}

// The parent's own bookings from today on: live ones first (soonest first), then declined and
// cancelled ones.
export async function listMyAppointments(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  await parentActor(session);
  const clock = await schoolClock(schoolId, now);
  const rows = await prisma.appointment.findMany({
    where: {
      schoolId,
      parentMembershipId: session.membershipId!,
      // Upcoming, and the last OUTCOME_DAYS days' meetings whose outcome has been recorded.
      OR: [
        { slot: { date: { gte: dbDate(clock.date) } } },
        {
          attendance: { not: null },
          slot: { date: { gte: dbDate(addDays(clock.date, -OUTCOME_DAYS)) } },
        },
      ],
    },
    select: {
      ...appointmentView,
      attendance: true, // the parent sees whether it took place; the note is staff-only
      slot: { select: slotView },
    },
    orderBy: [{ slot: { date: "asc" } }, { slot: { startTime: "asc" } }],
  });
  // Other free times with the same staff members, to move a live booking to.
  const free = await prisma.consultationSlot.findMany({
    where: {
      schoolId,
      staffMembershipId: { in: [...new Set(rows.map((a) => a.slot.staffMembershipId))] },
      archivedAt: null,
      ...upcoming(clock),
      appointments: { none: { status: { in: [...LIVE] } } },
    },
    select: slotView,
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  return rows
    .map((a) => {
      const live =
        (LIVE as readonly string[]).includes(a.status) && isoDate(a.slot.date) >= clock.date;
      return {
        id: a.id,
        status: a.status,
        reason: a.reason,
        note: a.note,
        learnerName: `${a.learner.firstName} ${a.learner.lastName}`,
        rescheduled: !!a.rescheduledFromId,
        attendance: a.attendance,
        slot: shapeSlot(a.slot),
        alternatives: live
          ? free.filter((s) => s.staffMembershipId === a.slot.staffMembershipId).map(shapeSlot)
          : [],
      };
    })
    .sort(
      (a, b) =>
        Number((LIVE as readonly string[]).includes(b.status)) -
        Number((LIVE as readonly string[]).includes(a.status)),
    );
}

export type MyAppointment = Awaited<ReturnType<typeof listMyAppointments>>[number];

// ─── After the meeting (week 10) ───────────────────────────

/** Recent meetings stay on the staff member's list for recording an outcome this many days. */
export const OUTCOME_DAYS = 14;

// The staff member's confirmed meetings that have started, from the last OUTCOME_DAYS days, with
// what was recorded: whether it took place and a short staff-only note.
export async function listMyRecentMeetings(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const staffMembershipId = session.membershipId ?? "";
  await authorize(session, "read", { type: "consultationSlot", staffMembershipId });
  const clock = await schoolClock(schoolId, now);
  const rows = await prisma.appointment.findMany({
    where: {
      schoolId,
      status: "confirmed",
      slot: {
        staffMembershipId,
        date: { gte: dbDate(addDays(clock.date, -OUTCOME_DAYS)), lte: dbDate(clock.date) },
      },
    },
    select: {
      ...appointmentView,
      attendance: true,
      outcomeNote: true,
      slot: { select: slotView },
    },
    orderBy: [{ slot: { date: "desc" } }, { slot: { startTime: "desc" } }],
  });
  return rows
    .filter((a) => {
      const date = isoDate(a.slot.date);
      return date < clock.date || a.slot.startTime <= clock.time; // started
    })
    .map((a) => ({
      id: a.id,
      reason: a.reason,
      learnerName: `${a.learner.firstName} ${a.learner.lastName}`,
      className: a.learner.class.name,
      parentName: a.parent.user.name,
      slot: shapeSlot(a.slot),
      attendance: a.attendance,
      outcomeNote: a.outcomeNote,
    }));
}

export type RecentMeeting = Awaited<ReturnType<typeof listMyRecentMeetings>>[number];

// The staff member records whether a confirmed meeting took place (attended / no-show) and a short
// note, once it has started. Recorded once; audited.
export async function recordMeetingOutcome(
  session: SessionContext,
  input: z.input<typeof meetingOutcomeInput>,
  now = new Date(),
) {
  const data = meetingOutcomeInput.parse(input);
  const { schoolId, appointment, resource } = await loadAppointment(session, data.appointmentId);
  await authorize(session, "approve", resource); // the staff member whose meeting it is
  if (appointment.status !== "confirmed") {
    throw new AppointmentRuleError("Only a confirmed meeting has an outcome.");
  }
  const clock = await schoolClock(schoolId, now);
  const date = isoDate(appointment.slot.date);
  if (date > clock.date || (date === clock.date && appointment.slot.startTime > clock.time)) {
    throw new AppointmentRuleError("Record the outcome once the meeting has started.");
  }
  return prisma.$transaction(async (tx) => {
    const before = await tx.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
    if (before.attendance) throw new AppointmentRuleError("The outcome is already recorded.");
    const after = await tx.appointment.update({
      where: { id: before.id },
      data: { attendance: data.attendance, outcomeNote: data.note, outcomeRecordedAt: now },
    });
    await audit(
      {
        session,
        action: "appointment.outcome",
        resource: { type: "Appointment", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
