import "server-only";

import { addDays, dbDate, isoDate } from "@/lib/dates";
import { type Actor, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";
import { RISK_WINDOW_DAYS, type RiskFacts, riskOf, riskOrder } from "@/server/services/risk";

import { learnerFacts, loadActor } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

// The green / amber / red learner list with visible reasons (mvp-plan week 8), for authorised staff
// only (role matrix v1.0 "View learner risk list"): a Teacher their own classes, an HOD the classes
// their department teaches, the Principal everyone. Never the Admin (G-19),
// learners or parents, and not in support mode.

const TEACHING = ["teacher", "hod", "principal"] as const;

async function schoolActor(session: SessionContext): Promise<Actor> {
  const actor = await loadActor(session);
  if (actor.kind === "platform" || !(TEACHING as readonly string[]).includes(actor.role)) {
    throw new ForbiddenError("read learnerRisk");
  }
  return actor;
}

// Every active class with the departments whose subjects are taught in it (can()'s facts).
async function classesWithDepartments(schoolId: string) {
  const classes = await prisma.class.findMany({
    where: { schoolId, archivedAt: null },
    select: {
      id: true,
      name: true,
      classSubjects: {
        where: { archivedAt: null },
        select: { subject: { select: { departmentId: true } } },
      },
    },
    orderBy: { name: "asc" },
  });
  return classes.map((c) => ({
    id: c.id,
    name: c.name,
    departmentIds: [...new Set(c.classSubjects.map((s) => s.subject.departmentId))],
  }));
}

/** The window's first and last dates ("YYYY-MM-DD"), ending today. */
export const riskWindow = (today: string) => ({
  from: addDays(today, -(RISK_WINDOW_DAYS - 1)),
  to: today,
});

// Attendance and missed-work counts in the window for some learners.
async function riskFacts(schoolId: string, learnerIds: string[], today: string) {
  const { from, to } = riskWindow(today);
  const range = { gte: dbDate(from), lte: dbDate(to) };
  const [attendance, work] = learnerIds.length
    ? await Promise.all([
        prisma.attendanceRecord.groupBy({
          by: ["learnerId", "status"],
          where: { schoolId, learnerId: { in: learnerIds }, date: range },
          _count: { _all: true },
        }),
        prisma.missedWork.groupBy({
          by: ["learnerId"],
          where: { schoolId, learnerId: { in: learnerIds }, resolvedAt: null, dueDate: range },
          _count: { _all: true },
        }),
      ])
    : [[], []];
  const facts = new Map<string, RiskFacts>(
    learnerIds.map((id) => [id, { present: 0, late: 0, absent: 0, missedWork: 0 }]),
  );
  for (const a of attendance) facts.get(a.learnerId)![a.status] = a._count._all;
  for (const w of work) facts.get(w.learnerId)!.missedWork = w._count._all;
  return facts;
}

// The learners the viewer may see, red first, each with their reasons and open referrals.
// `classId` narrows it to one of those classes.
export async function getRiskList(
  session: SessionContext,
  options: { classId?: string } = {},
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const actor = await schoolActor(session);
  const visible = (await classesWithDepartments(schoolId)).filter((c) =>
    can(actor, "read", {
      type: "learnerRisk",
      schoolId,
      learnerId: "",
      classIds: [c.id],
      departmentIds: c.departmentIds,
    }),
  );
  if (options.classId && !visible.some((c) => c.id === options.classId)) {
    throw new ForbiddenError("read learnerRisk");
  }
  const classIds = options.classId ? [options.classId] : visible.map((c) => c.id);
  const today = await schoolToday(schoolId, now);

  const learners = await prisma.learnerProfile.findMany({
    where: { schoolId, archivedAt: null, classId: { in: classIds } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      class: { select: { id: true, name: true } },
      _count: { select: { referrals: { where: { status: "open" } } } },
    },
  });
  const facts = await riskFacts(
    schoolId,
    learners.map((l) => l.id),
    today,
  );
  const rows = learners
    .map((l) => ({
      id: l.id,
      name: `${l.firstName} ${l.lastName}`,
      lastName: l.lastName,
      className: l.class.name,
      openReferrals: l._count.referrals,
      ...riskOf(facts.get(l.id)!),
    }))
    .sort(
      (a, b) =>
        riskOrder(a.risk) - riskOrder(b.risk) ||
        a.className.localeCompare(b.className) ||
        a.lastName.localeCompare(b.lastName),
    );
  return {
    date: today,
    window: riskWindow(today),
    classes: visible.map(({ id, name }) => ({ id, name })),
    classId: options.classId ?? null,
    learners: rows,
  };
}

export type RiskRow = Awaited<ReturnType<typeof getRiskList>>["learners"][number];

// One learner: level and reasons, the window's attendance, missed work, and what the viewer may do
// (log missed work for a subject they teach in the class; refer). Referrals: src/server/db/referral.ts.
export async function getLearnerRisk(session: SessionContext, learnerId: string, now = new Date()) {
  const { schoolId } = tenant(session);
  const facts = await learnerFacts(schoolId, learnerId);
  if (!facts) throw new NotFoundError("learner");
  const actor = await schoolActor(session);
  if (!can(actor, "read", { type: "learnerRisk", schoolId, ...facts })) {
    throw new ForbiddenError("read learnerRisk");
  }
  const today = await schoolToday(schoolId, now);
  const { from, to } = riskWindow(today);

  const [learner, absences, work, subjects, counts] = await Promise.all([
    prisma.learnerProfile.findFirstOrThrow({
      where: { id: learnerId, schoolId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        admissionNumber: true,
        class: { select: { id: true, name: true } },
      },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        schoolId,
        learnerId,
        status: { in: ["absent", "late"] },
        date: { gte: dbDate(from), lte: dbDate(to) },
      },
      select: { date: true, status: true },
      orderBy: { date: "desc" },
    }),
    // Unresolved missed work of any age, and work resolved within the window.
    prisma.missedWork.findMany({
      where: {
        schoolId,
        learnerId,
        OR: [{ resolvedAt: null }, { dueDate: { gte: dbDate(from) } }],
      },
      select: {
        id: true,
        title: true,
        dueDate: true,
        resolvedAt: true,
        classSubject: {
          select: { teacherMembershipId: true, subject: { select: { name: true } } },
        },
      },
      orderBy: { dueDate: "desc" },
    }),
    // Subjects the viewer teaches in this class: where they may log missed work.
    prisma.classSubject.findMany({
      where: {
        schoolId,
        classId: facts.classIds[0],
        teacherMembershipId: actor.membershipId,
        archivedAt: null,
      },
      select: { id: true, subject: { select: { name: true } } },
      orderBy: { subject: { name: "asc" } },
    }),
    riskFacts(schoolId, [learnerId], today),
  ]);

  const canLog = (teacherMembershipId: string | null) =>
    can(actor, "update", {
      type: "missedWork",
      schoolId,
      classId: facts.classIds[0],
      teacherMembershipId: teacherMembershipId ?? "",
    });
  const counted = counts.get(learnerId)!;
  return {
    date: today,
    window: { from, to },
    learner,
    ...riskOf(counted),
    attendance: {
      ...counted,
      days: counted.present + counted.late + counted.absent,
      absences: absences.map((a) => ({ date: isoDate(a.date), status: a.status })),
    },
    missedWork: work.map((w) => ({
      id: w.id,
      title: w.title,
      subjectName: w.classSubject.subject.name,
      dueDate: isoDate(w.dueDate),
      resolved: !!w.resolvedAt,
      canResolve: !w.resolvedAt && canLog(w.classSubject.teacherMembershipId),
    })),
    loggableSubjects: subjects.map((s) => ({ id: s.id, name: s.subject.name })),
  };
}
