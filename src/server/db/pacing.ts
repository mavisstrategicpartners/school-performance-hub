import "server-only";

import type { z } from "zod";

import { dbDate, isoDate, termWeek } from "@/lib/dates";
import { pacingNoteInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";
import { type Alert, type Pace, alertOf, paceOf, weeksBehind } from "@/server/services/pacing";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class PacingRuleError extends Error {}

const PACE_ORDER: Record<Pace, number> = { behind: 0, on_pace: 1, ahead: 2 };
const ALERT_ORDER: Record<Alert, number> = { red: 0, amber: 1, green: 2 };

const assignmentView = {
  id: true,
  teacherMembershipId: true,
  class: { select: { id: true, name: true, gradeId: true } },
  subject: { select: { id: true, name: true, departmentId: true } },
  teacher: { select: { user: { select: { name: true } } } },
} as const;

const noteView = {
  id: true,
  classSubjectId: true,
  week: true,
  kind: true,
  body: true,
  createdAt: true,
  author: { select: { id: true, role: true, user: { select: { name: true } } } },
} as const;

type Term = { id: string; startDate: Date };
type Assignment = {
  id: string;
  teacherMembershipId: string | null;
  class: { id: string; name: string; gradeId: string };
  subject: { id: string; name: string; departmentId: string };
  teacher: { user: { name: string } } | null;
};

async function runningTerm(schoolId: string, now: Date) {
  const date = await schoolToday(schoolId, now);
  const term = await prisma.term.findFirst({
    where: { schoolId, startDate: { lte: dbDate(date) }, endDate: { gte: dbDate(date) } },
  });
  return { date, term, week: term ? termWeek(term.startDate, date) : null };
}

// Pacing for each class-subject in the term: distinct topics done vs planned, the pace, how many
// weeks behind and the HOD alert level, plus the notes written on it this term. A topic counts as
// done for the class whoever taught the lesson (the timetabled teacher or, from week 6, relief).
async function pacingRows(schoolId: string, term: Term, week: number, assignments: Assignment[]) {
  if (assignments.length === 0) return [];
  const pairs = assignments.map((a) => ({ classId: a.class.id, subjectId: a.subject.id }));
  const [topics, records, notes] = await Promise.all([
    prisma.curriculumTopic.findMany({
      where: {
        schoolId,
        termId: term.id,
        archivedAt: null,
        OR: assignments.map((a) => ({ subjectId: a.subject.id, gradeId: a.class.gradeId })),
      },
      select: { id: true, week: true, title: true, subjectId: true, gradeId: true },
      orderBy: [{ week: "asc" }, { sortOrder: "asc" }],
    }),
    prisma.lessonRecord.findMany({
      where: { schoolId, slot: { termId: term.id, OR: pairs } },
      select: { status: true, topicId: true, slot: { select: { classId: true, subjectId: true } } },
    }),
    prisma.pacingNote.findMany({
      where: { schoolId, termId: term.id, classSubjectId: { in: assignments.map((a) => a.id) } },
      select: noteView,
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return assignments.map((a) => {
    const planned = topics.filter(
      (t) => t.subjectId === a.subject.id && t.gradeId === a.class.gradeId,
    );
    const mine = records.filter(
      (r) => r.slot.classId === a.class.id && r.slot.subjectId === a.subject.id,
    );
    const covered = new Set(mine.filter((r) => r.status === "done").map((r) => r.topicId));
    const done = planned.filter((t) => covered.has(t.id)).length;
    const byLastWeek = planned.filter((t) => t.week < week).length;
    const byThisWeek = planned.filter((t) => t.week <= week).length;
    const behind = weeksBehind({ done, plannedWeeks: planned.map((t) => t.week), week });
    const rowNotes = notes.filter((n) => n.classSubjectId === a.id);
    return {
      id: a.id,
      classId: a.class.id,
      className: a.class.name,
      subjectName: a.subject.name,
      departmentId: a.subject.departmentId,
      teacherMembershipId: a.teacherMembershipId,
      teacherName: a.teacher?.user.name ?? "No teacher assigned",
      done,
      byLastWeek,
      byThisWeek,
      total: planned.length,
      notDone: mine.filter((r) => r.status === "not_done").length,
      nextTopic: planned.find((t) => !covered.has(t.id)) ?? null,
      pace: paceOf({ done, byLastWeek, byThisWeek }),
      weeksBehind: behind,
      alert: alertOf(behind),
      notes: rowNotes,
      // The latest acknowledgement this week, if any: the alert has been seen.
      acknowledged:
        rowNotes.findLast((n) => n.kind === "acknowledgement" && n.week === week) ?? null,
    };
  });
}

export type PacingRow = Awaited<ReturnType<typeof pacingRows>>[number];
export type PacingNoteView = PacingRow["notes"][number];

// The signed-in member's own pacing in the running term: for each class and subject they teach
// (ClassSubject), topics done vs topics planned up to this week. Behind first.
export async function getMyPacing(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const membershipId = session.membershipId;
  if (!membershipId) throw new ForbiddenError("no membership in this school");
  // Own pacing: can() allows any teaching role and nobody else (the School Admin never, G-19).
  // The department only matters for reading someone else's, so it is left empty here.
  await authorize(session, "read", {
    type: "pacing",
    teacherMembershipId: membershipId,
    departmentId: "",
  });

  const { date, term, week } = await runningTerm(schoolId, now);
  if (!term || !week) return { date, term, week: null, rows: [] };

  const assignments = await prisma.classSubject.findMany({
    where: { schoolId, teacherMembershipId: membershipId, archivedAt: null },
    select: assignmentView,
  });
  const rows = await pacingRows(schoolId, term, week, assignments);
  rows.sort(
    (x, y) =>
      PACE_ORDER[x.pace] - PACE_ORDER[y.pace] ||
      x.subjectName.localeCompare(y.subjectName) ||
      x.className.localeCompare(y.className),
  );
  return { date, term, week, rows };
}

// The red/amber/green dashboard: every class-subject in the departments the member may see
// (can(): dashboard.read — an HOD their own departments, the Principal all; never the School
// Admin, G-19). `departmentId` narrows to one of those; anything else shows them all.
// Red first, then amber, then green; most weeks behind first within a colour.
export async function getDepartmentPacing(
  session: SessionContext,
  departmentId?: string,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  const departments = (
    await prisma.department.findMany({
      where: { schoolId, archivedAt: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    })
  ).filter((d) => can(actor, "read", { type: "dashboard", schoolId, departmentId: d.id }));
  if (departments.length === 0) throw new ForbiddenError("read dashboard");
  const chosen = departments.find((d) => d.id === departmentId) ?? null;
  const shown = chosen ? [chosen] : departments;

  const { date, term, week } = await runningTerm(schoolId, now);
  const empty = { date, term, week, departments, department: chosen, rows: [] };
  if (!term || !week) return { ...empty, week: null };

  const assignments = await prisma.classSubject.findMany({
    where: {
      schoolId,
      archivedAt: null,
      subject: { departmentId: { in: shown.map((d) => d.id) }, archivedAt: null },
    },
    select: assignmentView,
  });
  const rows = (await pacingRows(schoolId, term, week, assignments)).map((row) => ({
    ...row,
    // Never on your own pacing (an HOD who teaches in their own department).
    canComment: can(actor, "approve", {
      type: "pacing",
      schoolId,
      teacherMembershipId: row.teacherMembershipId ?? "",
      departmentId: row.departmentId,
    }),
  }));
  rows.sort(
    (x, y) =>
      ALERT_ORDER[x.alert] - ALERT_ORDER[y.alert] ||
      y.weeksBehind - x.weeksBehind ||
      x.teacherName.localeCompare(y.teacherName) ||
      x.subjectName.localeCompare(y.subjectName) ||
      x.className.localeCompare(y.className),
  );
  return { ...empty, rows };
}

export type DashboardRow = Awaited<ReturnType<typeof getDepartmentPacing>>["rows"][number];

// One class-subject in full: the term's topics (done or not), lessons not done with their reasons,
// and the notes. Readable by its teacher, their HOD and the Principal (can(): pacing.read).
export async function getPacingDetail(
  session: SessionContext,
  classSubjectId: string,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const assignment = await prisma.classSubject.findFirst({
    where: { id: classSubjectId, schoolId },
    select: assignmentView,
  });
  if (!assignment) throw new NotFoundError("class subject");
  const resource = {
    type: "pacing" as const,
    teacherMembershipId: assignment.teacherMembershipId ?? "",
    departmentId: assignment.subject.departmentId,
  };
  const actor = await authorize(session, "read", resource);

  const { date, term, week } = await runningTerm(schoolId, now);
  if (!term || !week) return { date, term, week: null, row: null, topics: [], missed: [] };

  const [[row], topics, records] = await Promise.all([
    pacingRows(schoolId, term, week, [assignment]),
    prisma.curriculumTopic.findMany({
      where: {
        schoolId,
        termId: term.id,
        archivedAt: null,
        subjectId: assignment.subject.id,
        gradeId: assignment.class.gradeId,
      },
      select: { id: true, week: true, title: true },
      orderBy: [{ week: "asc" }, { sortOrder: "asc" }],
    }),
    prisma.lessonRecord.findMany({
      where: {
        schoolId,
        slot: { termId: term.id, classId: assignment.class.id, subjectId: assignment.subject.id },
      },
      select: {
        id: true,
        date: true,
        status: true,
        topicId: true,
        reason: true,
        reasonNote: true,
        recoveryDate: true,
      },
      orderBy: { date: "asc" },
    }),
  ]);
  const doneOn = new Map<string, string>();
  for (const r of records) {
    if (r.status === "done" && r.topicId && !doneOn.has(r.topicId))
      doneOn.set(r.topicId, isoDate(r.date));
  }
  const withSchool = { ...resource, schoolId };
  return {
    date,
    term,
    week,
    row: {
      ...row,
      canComment: can(actor, "approve", withSchool),
      canRespond: can(actor, "respond", withSchool),
    },
    topics: topics.map((t) => ({ ...t, doneOn: doneOn.get(t.id) ?? null })),
    missed: records
      .filter((r) => r.status === "not_done")
      .map((r) => ({
        id: r.id,
        date: isoDate(r.date),
        reason: r.reason!,
        reasonNote: r.reasonNote,
        recoveryDate: isoDate(r.recoveryDate!),
      })),
  };
}

const NOTE_ACTIONS = {
  comment: "pacing.comment",
  acknowledgement: "pacing.acknowledge",
  response: "pacing.respond",
} as const;

// Add a note to a class-subject's pacing in the running term. Comment / acknowledge: the HOD of
// its department or the Principal, never on their own (can(): pacing.approve). Respond: its own
// teacher (pacing.respond), once someone has commented or acknowledged this term. Audited.
export async function addPacingNote(
  session: SessionContext,
  input: z.input<typeof pacingNoteInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = pacingNoteInput.parse(input);
  const assignment = await prisma.classSubject.findFirst({
    where: { id: data.classSubjectId, schoolId, archivedAt: null },
    select: { id: true, teacherMembershipId: true, subject: { select: { departmentId: true } } },
  });
  if (!assignment) throw new NotFoundError("class subject");
  await authorize(session, data.kind === "response" ? "respond" : "approve", {
    type: "pacing",
    teacherMembershipId: assignment.teacherMembershipId ?? "",
    departmentId: assignment.subject.departmentId,
  });
  const authorMembershipId = session.membershipId!; // authorize() refused anyone without one

  const { term, week } = await runningTerm(schoolId, now);
  if (!term || !week) throw new PacingRuleError("No term is running today.");

  return prisma.$transaction(async (tx) => {
    if (data.kind === "response") {
      const toAnswer = await tx.pacingNote.count({
        where: {
          schoolId,
          termId: term.id,
          classSubjectId: assignment.id,
          kind: { not: "response" },
        },
      });
      if (!toAnswer) throw new PacingRuleError("There is no comment to respond to yet.");
    }
    const note = await tx.pacingNote.create({
      data: {
        schoolId,
        classSubjectId: assignment.id,
        termId: term.id,
        week,
        kind: data.kind,
        body: data.body,
        authorMembershipId,
        createdAt: now, // orders the thread
      },
    });
    await audit(
      {
        session,
        action: NOTE_ACTIONS[data.kind],
        resource: { type: "PacingNote", id: note.id },
        after: note,
      },
      tx,
    );
    return note;
  });
}
