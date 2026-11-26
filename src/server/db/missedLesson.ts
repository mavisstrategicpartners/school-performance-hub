import "server-only";

import type { z } from "zod";

import { addDays, dbDate, formatDate, isoDate, localDate, localTime, weekdayOf } from "@/lib/dates";
import { caseDecisionInput, caseResponseInput, missedLessonReportInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";
import {
  type CaseStatus,
  LEARNER_STATUS_LABELS,
  REPORTS_PER_DAY,
  hasStarted,
  patternFlags,
  readyToDecide,
  responseDueAt,
} from "@/server/services/verification";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class VerificationRuleError extends Error {}

// Missed-lesson reports and verification (mvp-plan week 7, role matrix v1.0 "Lesson verification").
//   Learner   reports one of their own class's lessons today, once it has started (one per lesson,
//             REPORTS_PER_DAY per day), and sees their own reports' status only.
//   Teacher   sees cases about their own lessons (count and slot, never who reported: G-01) and
//             responds once.
//   HOD       decides cases in their departments; Principal anywhere. Never about their own lesson.
// An upheld decision is the only path from a learner report to a lesson record (standing rule 3).

const VERIFIED_NOTE = "Verified missed-lesson report";
const RECENT_DAYS = 30;

async function schoolNow(schoolId: string, now: Date) {
  const { timezone } = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { timezone: true },
  });
  return {
    date: localDate(timezone, now),
    time: localTime(timezone, now),
    // A moment as the school reads it, e.g. "Friday 22 January, 09:15".
    at: (d: Date) => `${formatDate(localDate(timezone, d))}, ${localTime(timezone, d)}`,
  };
}

const lessonSelect = {
  period: { select: { name: true, startTime: true, endTime: true } },
  subject: { select: { name: true, departmentId: true } },
  class: { select: { id: true, name: true } },
} as const;

// ─── Learner ───────────────────────────────────────────────

// Today's lessons for the learner's class, each with whether they may report it now, plus their
// own reports from the last RECENT_DAYS days with a status (never the outcome or the teacher).
export async function getLearnerLessons(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (actor.kind === "platform" || actor.role !== "learner") {
    throw new ForbiddenError("learners only");
  }
  const classId = actor.classIds[0];
  const { date, time } = await schoolNow(schoolId, now);
  const day = weekdayOf(date);
  const term = await prisma.term.findFirst({
    where: { schoolId, startDate: { lte: dbDate(date) }, endDate: { gte: dbDate(date) } },
  });
  const memberId = session.membershipId!;

  const [slots, mine] = await Promise.all([
    classId && day && term
      ? prisma.timetableSlot.findMany({
          where: { schoolId, termId: term.id, classId, day },
          select: {
            id: true,
            ...lessonSelect,
            missedCases: {
              where: { date: dbDate(date) },
              select: {
                status: true,
                reports: { where: { reporterMembershipId: memberId }, select: { id: true } },
              },
            },
          },
          orderBy: { period: { sortOrder: "asc" } },
        })
      : [],
    prisma.missedLessonReport.findMany({
      where: {
        schoolId,
        reporterMembershipId: memberId,
        date: { gte: dbDate(addDays(date, -RECENT_DAYS)) },
      },
      select: {
        id: true,
        date: true,
        createdAt: true,
        case: { select: { status: true, slot: { select: lessonSelect } } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const reportsToday = mine.filter((r) => isoDate(r.date) === date).length;
  const limitReached = reportsToday >= REPORTS_PER_DAY;

  return {
    date,
    term,
    hasClass: !!classId,
    reportsToday,
    limit: REPORTS_PER_DAY,
    lessons: slots.map(({ missedCases, ...slot }) => {
      const reported = (missedCases[0]?.reports.length ?? 0) > 0;
      const decided = !!missedCases[0] && missedCases[0].status !== "open";
      const started = hasStarted(slot.period.startTime, time);
      return {
        id: slot.id,
        period: slot.period,
        subjectName: slot.subject.name,
        reported,
        canReport: started && !reported && !decided && !limitReached,
        // Why the button isn't there, in the learner's terms.
        note: reported
          ? "You reported this lesson."
          : decided
            ? "This lesson has already been reviewed."
            : !started
              ? "You can report this lesson once it has started."
              : limitReached
                ? `You have reached today's limit of ${REPORTS_PER_DAY} reports.`
                : null,
      };
    }),
    reports: mine.map((r) => ({
      id: r.id,
      date: isoDate(r.date),
      subjectName: r.case.slot.subject.name,
      period: r.case.slot.period,
      status: LEARNER_STATUS_LABELS[r.case.status as CaseStatus],
    })),
  };
}

export type LearnerLesson = Awaited<ReturnType<typeof getLearnerLessons>>["lessons"][number];

// A learner reports that one of their class's lessons today did not take place. The first report
// of a lesson opens its case; later reports join it (duplicates grouped).
export async function reportMissedLesson(
  session: SessionContext,
  input: z.input<typeof missedLessonReportInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = missedLessonReportInput.parse(input);
  const slot = await prisma.timetableSlot.findFirst({
    where: { id: data.slotId, schoolId },
    select: {
      id: true,
      day: true,
      classId: true,
      teacherMembershipId: true,
      period: { select: { startTime: true } },
      subject: { select: { departmentId: true } },
      term: { select: { startDate: true, endDate: true } },
    },
  });
  if (!slot) throw new NotFoundError("lesson");
  const { date, time } = await schoolNow(schoolId, now);
  // Whoever was responsible that day: today's confirmed relief teacher, else the slot's teacher.
  const relief = await prisma.reliefAssignment.findFirst({
    where: { schoolId, slotId: slot.id, date: dbDate(date), status: "confirmed" },
    select: { reliefMembershipId: true },
  });
  const teacherMembershipId = relief?.reliefMembershipId ?? slot.teacherMembershipId;
  await authorize(session, "create", {
    type: "missedLessonReport",
    classId: slot.classId,
    departmentId: slot.subject.departmentId,
    teacherMembershipId,
  });
  const reporterMembershipId = session.membershipId!; // authorize() refused anyone without one

  const inTerm = date >= isoDate(slot.term.startDate) && date <= isoDate(slot.term.endDate);
  if (!inTerm || weekdayOf(date) !== slot.day) {
    throw new VerificationRuleError("That lesson isn't on your timetable today.");
  }
  if (!hasStarted(slot.period.startTime, time)) {
    throw new VerificationRuleError("You can report this lesson once it has started.");
  }

  const key = { schoolId, slotId: slot.id, date: dbDate(date) };
  return prisma.$transaction(async (tx) => {
    const today = await tx.missedLessonReport.count({
      where: { schoolId, reporterMembershipId, date: dbDate(date) },
    });
    if (today >= REPORTS_PER_DAY) {
      throw new VerificationRuleError(
        `You have reached today's limit of ${REPORTS_PER_DAY} reports.`,
      );
    }
    let missedCase = await tx.missedLessonCase.findUnique({
      where: { schoolId_slotId_date: key },
    });
    if (missedCase && missedCase.status !== "open") {
      throw new VerificationRuleError("This lesson has already been reviewed.");
    }
    if (!missedCase) {
      // createdAt from `now`: the response window runs from it (readyToDecide).
      missedCase = await tx.missedLessonCase.create({
        data: { ...key, teacherMembershipId, createdAt: now },
      });
      await audit(
        {
          session,
          action: "missedLessonCase.open",
          resource: { type: "MissedLessonCase", id: missedCase.id },
          after: missedCase,
        },
        tx,
      );
    }
    const report = await tx.missedLessonReport.create({
      data: {
        schoolId,
        caseId: missedCase.id,
        reporterMembershipId,
        date: dbDate(date),
        createdAt: now,
      },
    });
    await audit(
      {
        session,
        action: "missedLessonReport.create",
        resource: { type: "MissedLessonReport", id: report.id },
        after: report,
      },
      tx,
    );
    return report;
  });
}

// ─── Teacher ───────────────────────────────────────────────

// Cases about the signed-in member's own lessons from the last RECENT_DAYS days: the slot, the date
// and how many learners reported it. Never who (G-01): reporters are not even loaded.
export async function getMyCases(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const membershipId = session.membershipId;
  if (!membershipId) throw new ForbiddenError("no membership in this school");
  const { date, at } = await schoolNow(schoolId, now);
  const cases = await prisma.missedLessonCase.findMany({
    where: {
      schoolId,
      teacherMembershipId: membershipId,
      date: { gte: dbDate(addDays(date, -RECENT_DAYS)) },
    },
    select: {
      id: true,
      date: true,
      status: true,
      responseBody: true,
      respondedAt: true,
      decisionNote: true,
      createdAt: true,
      slot: { select: { classId: true, ...lessonSelect } },
      _count: { select: { reports: true } },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  const departmentIds = [...new Set(cases.map((c) => c.slot.subject.departmentId))];
  await Promise.all(
    departmentIds.map((departmentId) =>
      authorize(session, "read", {
        type: "missedLessonReport",
        classId: "",
        departmentId,
        teacherMembershipId: membershipId,
      }),
    ),
  );
  return cases.map((c) => ({
    id: c.id,
    date: isoDate(c.date),
    status: c.status as CaseStatus,
    period: c.slot.period,
    subjectName: c.slot.subject.name,
    className: c.slot.class.name,
    reports: c._count.reports,
    response: c.responseBody,
    responseDue: at(responseDueAt(c.createdAt)),
    decisionNote: c.status === "open" ? null : c.decisionNote,
    canRespond: c.status === "open" && !c.respondedAt,
  }));
}

export type MyCase = Awaited<ReturnType<typeof getMyCases>>[number];

// The teacher's right of response: once per case, before the decision.
export async function respondToCase(
  session: SessionContext,
  input: z.input<typeof caseResponseInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = caseResponseInput.parse(input);
  const found = await prisma.missedLessonCase.findFirst({
    where: { id: data.caseId, schoolId },
    select: {
      teacherMembershipId: true,
      slot: { select: { classId: true, subject: { select: { departmentId: true } } } },
    },
  });
  if (!found) throw new NotFoundError("report");
  await authorize(session, "respond", {
    type: "missedLessonReport",
    classId: found.slot.classId,
    departmentId: found.slot.subject.departmentId,
    teacherMembershipId: found.teacherMembershipId,
  });
  return prisma.$transaction(async (tx) => {
    const before = await tx.missedLessonCase.findUniqueOrThrow({ where: { id: data.caseId } });
    if (before.status !== "open")
      throw new VerificationRuleError("This report is already decided.");
    if (before.respondedAt) throw new VerificationRuleError("You have already responded.");
    const after = await tx.missedLessonCase.update({
      where: { id: before.id },
      data: { responseBody: data.body, respondedAt: now },
    });
    await audit(
      {
        session,
        action: "missedLessonCase.respond",
        resource: { type: "MissedLessonCase", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// ─── HOD and Principal ─────────────────────────────────────

// The verification queue: open cases first, then the last RECENT_DAYS days' decisions, in the
// viewer's scope (HOD: own departments; Principal: the whole school). Cases about the viewer's own
// lessons are left out: they appear under their own lesson reports, without names (G-01). Pattern
// flags list teachers with repeated upheld cases, for review only.
export async function getVerificationQueue(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (actor.kind === "platform") throw new ForbiddenError("read missedLessonReport");
  const inScope = (departmentId: string) =>
    can(actor, "read", {
      type: "missedLessonReport",
      schoolId,
      classId: "",
      departmentId,
      teacherMembershipId: "",
    });
  const principal = actor.role === "principal";
  if (!principal && !actor.departmentIds.some(inScope)) {
    throw new ForbiddenError("read missedLessonReport");
  }
  const { date, at } = await schoolNow(schoolId, now);
  const since = dbDate(addDays(date, -RECENT_DAYS));

  const cases = await prisma.missedLessonCase.findMany({
    where: {
      schoolId,
      teacherMembershipId: { not: actor.membershipId },
      ...(principal
        ? {}
        : { slot: { subject: { departmentId: { in: [...actor.departmentIds] } } } }),
      OR: [{ status: "open" }, { date: { gte: since } }],
    },
    select: {
      id: true,
      slotId: true,
      date: true,
      status: true,
      teacherMembershipId: true,
      responseBody: true,
      respondedAt: true,
      decisionNote: true,
      decidedAt: true,
      createdAt: true,
      teacher: { select: { user: { select: { name: true } } } },
      slot: { select: { classId: true, ...lessonSelect } },
      reports: {
        select: { reporter: { select: { user: { select: { name: true } } } } },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  const visible = cases.filter((c) => inScope(c.slot.subject.departmentId));
  const records = visible.length
    ? await prisma.lessonRecord.findMany({
        where: { schoolId, OR: visible.map((c) => ({ slotId: c.slotId, date: c.date })) },
        select: { slotId: true, date: true, status: true, reason: true, reasonNote: true },
      })
    : [];
  const recordOf = (slotId: string, d: Date) =>
    records.find((r) => r.slotId === slotId && r.date.getTime() === d.getTime()) ?? null;

  const rows = visible
    .map((c) => {
      const record = recordOf(c.slotId, c.date);
      const open = c.status === "open";
      const ready = readyToDecide(c, now);
      return {
        id: c.id,
        date: isoDate(c.date),
        status: c.status as CaseStatus,
        period: c.slot.period,
        subjectName: c.slot.subject.name,
        className: c.slot.class.name,
        teacherMembershipId: c.teacherMembershipId,
        teacherName: c.teacher.user.name,
        reporters: c.reports.map((r) => r.reporter.user.name),
        response: c.responseBody,
        responseDue: at(responseDueAt(c.createdAt)),
        decisionNote: c.decisionNote,
        record,
        // Upheld turns the record into "not done" unless it already is: then a recovery date.
        needsRecoveryDate: record?.status !== "not_done",
        canDecide:
          open &&
          ready &&
          can(actor, "verify", {
            type: "missedLessonReport",
            schoolId,
            classId: c.slot.classId,
            departmentId: c.slot.subject.departmentId,
            teacherMembershipId: c.teacherMembershipId,
          }),
        awaitingResponse: open && !ready,
      };
    })
    .sort((a, b) => Number(b.status === "open") - Number(a.status === "open"));

  const names = new Map(rows.map((r) => [r.teacherMembershipId, r.teacherName]));
  const flags = patternFlags(rows, date).map((f) => ({
    ...f,
    teacherName: names.get(f.teacherMembershipId)!,
  }));

  return { date, cases: rows, flags };
}

export type QueueCase = Awaited<ReturnType<typeof getVerificationQueue>>["cases"][number];

// Decide a case: upheld (the lesson did not take place) or dismissed (it did). Upheld makes the
// lesson record "not done" — creating it if the teacher never marked the lesson — unless it already
// is. Dismissed leaves the record as it was. The decision and any record change are audited
// together, in one transaction.
export async function decideCase(
  session: SessionContext,
  input: z.input<typeof caseDecisionInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = caseDecisionInput.parse(input);
  const found = await prisma.missedLessonCase.findFirst({
    where: { id: data.caseId, schoolId },
    select: {
      teacherMembershipId: true,
      slot: { select: { classId: true, subject: { select: { departmentId: true } } } },
    },
  });
  if (!found) throw new NotFoundError("report");
  await authorize(session, "verify", {
    type: "missedLessonReport",
    classId: found.slot.classId,
    departmentId: found.slot.subject.departmentId,
    teacherMembershipId: found.teacherMembershipId,
  });
  const decidedByMembershipId = session.membershipId!; // authorize() refused anyone without one

  return prisma.$transaction(async (tx) => {
    const before = await tx.missedLessonCase.findUniqueOrThrow({ where: { id: data.caseId } });
    if (before.status !== "open")
      throw new VerificationRuleError("This report is already decided.");
    if (!readyToDecide(before, now)) {
      throw new VerificationRuleError(
        "The teacher can still respond. Decide after they respond or their time to respond ends.",
      );
    }
    const caseDate = isoDate(before.date);
    const key = { schoolId, slotId: before.slotId, date: before.date };
    const record = await tx.lessonRecord.findUnique({ where: { schoolId_slotId_date: key } });

    if (data.decision === "upheld" && record?.status !== "not_done") {
      if (!data.recoveryDate) throw new VerificationRuleError("Choose a recovery date.");
      if (data.recoveryDate <= caseDate) {
        throw new VerificationRuleError("The recovery date must be after the lesson.");
      }
      const fields = {
        status: "not_done" as const,
        topicId: null,
        reason: "other" as const,
        reasonNote: VERIFIED_NOTE,
        recoveryDate: dbDate(data.recoveryDate),
        recordedByMembershipId: decidedByMembershipId,
      };
      const after = await tx.lessonRecord.upsert({
        where: { schoolId_slotId_date: key },
        create: { ...key, ...fields, createdAt: now },
        update: fields,
      });
      await audit(
        {
          session,
          action: record ? "lessonRecord.update" : "lessonRecord.create",
          resource: { type: "LessonRecord", id: after.id },
          before: record,
          after,
          meta: { missedLessonCaseId: before.id },
        },
        tx,
      );
    }

    const after = await tx.missedLessonCase.update({
      where: { id: before.id },
      data: {
        status: data.decision,
        decisionNote: data.note,
        decidedByMembershipId,
        decidedAt: now,
      },
    });
    await audit(
      {
        session,
        action: data.decision === "upheld" ? "missedLessonCase.uphold" : "missedLessonCase.dismiss",
        resource: { type: "MissedLessonCase", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
