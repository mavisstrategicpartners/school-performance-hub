import "server-only";

import { addDays, dbDate, isoDate, localDate, mondayOf } from "@/lib/dates";
import { zonedInstant } from "@/server/services/officeHours";
import { toCsv } from "@/lib/csv";
import { APPOINTMENT_REASON_LABELS } from "@/lib/validation";
import { audit } from "@/server/audit";
import { type Actor, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { loadActor } from "./actor";
import { prisma } from "./client";
import { getVerificationQueue } from "./missedLesson";
import { getDepartmentPacing } from "./pacing";
import { listReferrals } from "./referral";
import { getReliefBoard } from "./relief";
import { ForbiddenError, tenant } from "./tenant";

// The leadership exceptions dashboard (mvp-plan week 10, role matrix v1.0 "Leadership dashboard":
// HOD dept view, Principal all; never the Admin, G-19). Five exception lists, each built by the
// module that owns it, so each keeps its own permission rule:
//   curriculum delays     red pacing (getDepartmentPacing: dashboard.read)
//   uncovered classes     today's lessons with no relief (getReliefBoard: relief.read)
//   open verifications    undecided missed-lesson cases (getVerificationQueue); never reporters'
//                         names here (G-01 applies to teachers, but the dashboard doesn't need them)
//   overdue referrals     open past their due date (listReferrals: referral.read)
//   pending appointments  requests waiting for staff (appointment.read: the Principal all, others
//                         their own)
// Trends are counts only, never names: lesson completion, verification outcomes, referral closure
// time and weekly active users, over the last TREND_WEEKS weeks.
// Each list exports to CSV (dashboard.export); every export writes an audit row.

export const TREND_WEEKS = 4;

export const EXCEPTION_KINDS = [
  "curriculum",
  "uncovered",
  "verifications",
  "referrals",
  "appointments",
] as const;
export type ExceptionKind = (typeof EXCEPTION_KINDS)[number];

export const EXCEPTION_LABELS: Record<ExceptionKind, string> = {
  curriculum: "Curriculum delays",
  uncovered: "Uncovered classes today",
  verifications: "Open verifications",
  referrals: "Overdue referrals",
  appointments: "Pending appointments",
};

// The Principal, or an HOD who heads at least one department. Everyone else is refused.
async function leader(session: SessionContext) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (actor.kind === "platform") throw new ForbiddenError("read dashboard");
  const principal = actor.role === "principal";
  const departments = principal
    ? null
    : actor.departmentIds.filter((departmentId) =>
        can(actor, "read", { type: "dashboard", schoolId, departmentId }),
      );
  if (!principal && !departments?.length) throw new ForbiddenError("read dashboard");
  return { schoolId, actor, principal, departments };
}

async function pendingAppointments(
  schoolId: string,
  actor: Actor,
  today: string,
  timezone: string,
) {
  const rows = await prisma.appointment.findMany({
    where: { schoolId, status: "requested", slot: { date: { gte: dbDate(today) } } },
    select: {
      id: true,
      reason: true,
      learnerId: true,
      createdAt: true,
      parent: { select: { userId: true, user: { select: { name: true } } } },
      learner: { select: { firstName: true, lastName: true } },
      slot: {
        select: {
          date: true,
          startTime: true,
          staffMembershipId: true,
          staff: { select: { user: { select: { name: true } } } },
        },
      },
    },
    orderBy: [{ slot: { date: "asc" } }, { slot: { startTime: "asc" } }],
  });
  return rows
    .filter((a) =>
      can(actor, "read", {
        type: "appointment",
        schoolId,
        learnerId: a.learnerId,
        staffMembershipId: a.slot.staffMembershipId,
        bookedByUserId: a.parent.userId,
      }),
    )
    .map((a) => ({
      id: a.id,
      date: isoDate(a.slot.date),
      startTime: a.slot.startTime,
      staffName: a.slot.staff.user.name,
      parentName: a.parent.user.name,
      learnerName: `${a.learner.firstName} ${a.learner.lastName}`,
      reason: APPOINTMENT_REASON_LABELS[a.reason],
      requestedOn: localDate(timezone, a.createdAt), // the school's date, not UTC's
    }));
}

/** The five exception lists for the signed-in Principal (whole school) or HOD (own departments). */
export async function getExceptions(session: SessionContext, now = new Date()) {
  const { schoolId, actor, principal, departments } = await leader(session);
  const [pacing, relief, queue, referrals, school] = await Promise.all([
    // A school with no departments yet has no pacing to show (the Principal is still allowed).
    getDepartmentPacing(session, undefined, now).catch((error) => {
      if (principal && error instanceof ForbiddenError) {
        return { departments: [], rows: [], week: null };
      }
      throw error;
    }),
    getReliefBoard(session, now),
    getVerificationQueue(session, now),
    listReferrals(session, {}, now),
    prisma.school.findUniqueOrThrow({ where: { id: schoolId }, select: { timezone: true } }),
  ]);
  const today = localDate(school.timezone, now);
  return {
    date: today,
    scope: principal ? ("school" as const) : ("department" as const),
    departments: pacing.departments
      .filter((d) => principal || departments!.includes(d.id))
      .map((d) => d.name),
    week: pacing.week,
    curriculum: pacing.rows
      .filter((r) => r.alert === "red")
      .map((r) => ({
        id: r.id,
        classId: r.classId,
        className: r.className,
        subjectName: r.subjectName,
        teacherMembershipId: r.teacherMembershipId,
        teacherName: r.teacherName,
        weeksBehind: r.weeksBehind,
        done: r.done,
        expected: r.byThisWeek,
        acknowledged: !!r.acknowledged,
      })),
    uncovered: relief.lessons
      .filter((l) => l.cover === "uncovered")
      .map((l) => ({
        id: l.id,
        period: l.period.name,
        startTime: l.period.startTime,
        className: l.className,
        subjectName: l.subjectName,
        teacherName: l.teacherName,
        teacherStatus: l.teacherStatus,
      })),
    verifications: queue.cases
      .filter((c) => c.status === "open")
      .map((c) => ({
        id: c.id,
        date: c.date,
        className: c.className,
        subjectName: c.subjectName,
        teacherName: c.teacherName,
        reports: c.reporters.length,
        responded: !!c.response,
        canDecide: c.canDecide,
      })),
    referrals: referrals.referrals
      .filter((r) => r.overdue)
      .map((r) => ({
        id: r.id,
        learnerName: r.learnerName,
        className: r.className,
        ownerName: r.ownerName,
        dueDate: r.dueDate,
        daysOverdue: Math.round(
          (dbDate(today).getTime() - dbDate(r.dueDate).getTime()) / 86_400_000,
        ),
      })),
    appointments: await pendingAppointments(schoolId, actor, today, school.timezone),
  };
}

export type Exceptions = Awaited<ReturnType<typeof getExceptions>>;

// ─── Trends (counts only) ──────────────────────────────────

const ratio = (n: number, d: number) => (d === 0 ? null : Math.round((n / d) * 100));

/** Weekly counts for the last TREND_WEEKS weeks (Monday to Sunday, school time), oldest first. */
export async function getTrends(session: SessionContext, now = new Date()) {
  const { schoolId, principal, departments } = await leader(session);
  const school = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { timezone: true },
  });
  const thisMonday = mondayOf(localDate(school.timezone, now));
  const weeks = Array.from({ length: TREND_WEEKS }, (_, i) =>
    addDays(thisMonday, (i - TREND_WEEKS + 1) * 7),
  );
  // Date-only columns (lesson and case dates) compare as dates; instants (activity, closures)
  // start and fall into weeks by the school's clock, not UTC's (00:00 Monday SAST is Sunday 22:00
  // UTC).
  const from = dbDate(weeks[0]);
  const fromInstant = zonedInstant(weeks[0], "00:00", school.timezone);
  const weekOfInstant = (at: Date) => mondayOf(localDate(school.timezone, at));
  const inDept = principal ? {} : { subject: { departmentId: { in: departments! } } };

  const [records, cases, closed, activity, staff] = await Promise.all([
    prisma.lessonRecord.findMany({
      where: { schoolId, date: { gte: from }, slot: inDept },
      select: { date: true, status: true },
    }),
    prisma.missedLessonCase.findMany({
      where: { schoolId, date: { gte: from }, slot: inDept },
      select: { date: true, status: true },
    }),
    prisma.referral.findMany({
      where: { schoolId, status: "closed", closedAt: { gte: fromInstant } },
      select: {
        createdAt: true,
        closedAt: true,
        learner: { select: { class: { select: { classSubjects: { select: inDeptSelect } } } } },
      },
    }),
    // Anyone with an audit row that week was active (entering the school writes one).
    prisma.auditLog.findMany({
      where: {
        schoolId,
        scope: "school",
        actorUserId: { not: null },
        createdAt: { gte: fromInstant },
      },
      select: { actorUserId: true, createdAt: true },
    }),
    // An HOD counts their department's staff only.
    principal
      ? null
      : prisma.membership.findMany({
          where: {
            schoolId,
            OR: [
              { classSubjects: { some: { subject: { departmentId: { in: departments! } } } } },
              { departmentsHeaded: { some: { id: { in: departments! } } } },
            ],
          },
          select: { userId: true },
        }),
  ]);
  const staffIds = staff ? new Set(staff.map((s) => s.userId)) : null;
  const closedInScope = principal
    ? closed
    : closed.filter((r) =>
        r.learner.class.classSubjects.some((cs) => departments!.includes(cs.subject.departmentId)),
      );

  return {
    scope: principal ? ("school" as const) : ("department" as const),
    weeks: weeks.map((week) => {
      const rec = records.filter((r) => mondayOf(isoDate(r.date)) === week);
      const done = rec.filter((r) => r.status === "done").length;
      const wc = cases.filter((c) => mondayOf(isoDate(c.date)) === week);
      const cl = closedInScope.filter((r) => weekOfInstant(r.closedAt!) === week);
      const days = cl.map((r) => (r.closedAt!.getTime() - r.createdAt.getTime()) / 86_400_000);
      const active = new Set(
        activity
          .filter((a) => weekOfInstant(a.createdAt) === week)
          .map((a) => a.actorUserId!)
          .filter((id) => !staffIds || staffIds.has(id)),
      );
      return {
        week,
        lessonsMarked: rec.length,
        completionRate: ratio(done, rec.length),
        reports: wc.length,
        upheld: wc.filter((c) => c.status === "upheld").length,
        dismissed: wc.filter((c) => c.status === "dismissed").length,
        undecided: wc.filter((c) => c.status === "open").length,
        referralsClosed: cl.length,
        averageDaysToClose: days.length
          ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10
          : null,
        activeUsers: active.size,
      };
    }),
  };
}

const inDeptSelect = { subject: { select: { departmentId: true } } } as const;

export type Trends = Awaited<ReturnType<typeof getTrends>>;

// ─── CSV export ────────────────────────────────────────────

const COLUMNS: Record<ExceptionKind, string[]> = {
  curriculum: [
    "class",
    "subject",
    "teacher",
    "weeksBehind",
    "topicsDone",
    "topicsExpected",
    "acknowledged",
  ],
  uncovered: ["period", "start", "class", "subject", "teacher", "teacherStatus"],
  verifications: ["lessonDate", "class", "subject", "teacher", "reports", "teacherResponded"],
  referrals: ["learner", "class", "owner", "dueDate", "daysOverdue"],
  appointments: ["date", "time", "staff", "parent", "learner", "reason", "requestedOn"],
};

function rowsOf(e: Exceptions, kind: ExceptionKind): unknown[][] {
  switch (kind) {
    case "curriculum":
      return e.curriculum.map((r) => [
        r.className,
        r.subjectName,
        r.teacherName,
        r.weeksBehind,
        r.done,
        r.expected,
        r.acknowledged ? "yes" : "no",
      ]);
    case "uncovered":
      return e.uncovered.map((r) => [
        r.period,
        r.startTime,
        r.className,
        r.subjectName,
        r.teacherName,
        r.teacherStatus,
      ]);
    case "verifications":
      return e.verifications.map((r) => [
        r.date,
        r.className,
        r.subjectName,
        r.teacherName,
        r.reports,
        r.responded ? "yes" : "no",
      ]);
    case "referrals":
      return e.referrals.map((r) => [
        r.learnerName,
        r.className,
        r.ownerName,
        r.dueDate,
        r.daysOverdue,
      ]);
    case "appointments":
      return e.appointments.map((r) => [
        r.date,
        r.startTime,
        r.staffName,
        r.parentName,
        r.learnerName,
        r.reason,
        r.requestedOn,
      ]);
  }
}

/**
 * One exception list as CSV, for the viewer's scope. Needs dashboard.export (Principal; an HOD for
 * their departments) and writes an audit row (dashboard.export) before returning anything.
 */
export async function exportExceptionsCsv(
  session: SessionContext,
  kind: ExceptionKind,
  now = new Date(),
) {
  const { schoolId, actor, principal, departments } = await leader(session);
  const allowed = principal
    ? can(actor, "export", { type: "dashboard", schoolId })
    : departments!.every((departmentId) =>
        can(actor, "export", { type: "dashboard", schoolId, departmentId }),
      );
  if (!allowed) throw new ForbiddenError("export dashboard");
  const exceptions = await getExceptions(session, now);
  const rows = rowsOf(exceptions, kind);
  await prisma.$transaction((tx) =>
    audit(
      {
        session,
        action: "dashboard.export",
        resource: { type: "Dashboard" },
        meta: {
          list: kind,
          rows: rows.length,
          format: "csv",
          scope: exceptions.scope,
          ...(principal ? {} : { departmentIds: departments }),
        },
      },
      tx,
    ),
  );
  return {
    filename: `${kind}-${exceptions.date}.csv`,
    csv: toCsv(COLUMNS[kind], rows),
  };
}
