import { beforeAll, describe, expect, it } from "vitest";

import {
  bookAppointment,
  createSlot as offerSlot,
  rescheduleAppointment,
} from "@/server/db/appointment";
import { recordMissedWork, saveRegister } from "@/server/db/attendance";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { publishConsentRequest, recordConsent } from "@/server/db/consent";
import { createTopic } from "@/server/db/curriculumTopic";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { linkGuardian } from "@/server/db/guardianLink";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import { markLesson } from "@/server/db/lessonRecord";
import { MESSAGE_LIMITS, sendNewMessage } from "@/server/db/message";
import { decideCase, reportMissedLesson, respondToCase } from "@/server/db/missedLesson";
import { acknowledgeNotice, publishNotice } from "@/server/db/notice";
import { dispatchNotifications } from "@/server/db/notify";
import { addPacingNote } from "@/server/db/pacing";
import { addReferralEntry, createReferral } from "@/server/db/referral";
import { assignRelief, setStaffStatus } from "@/server/db/relief";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";

import { addLearnerAccount, addMember, schoolWithAdmin } from "../helpers/fixtures";

// Week 10 hardening, safety invariant: all timestamps in one write come from the same clock. A
// write that is given `now` stores it as createdAt (or sentAt) too, never Prisma's own app clock,
// so "opened", "requested", "answered" and "logged" times match the rule checks made at `now`.
// The audit log is the one deliberate exception: Postgres stamps it (docs/audit-scorecard.md).

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, hod: Member, parent: Member;
let teachers: Member[];
let learner: Awaited<ReturnType<typeof addLearnerAccount>>;
const id = {} as Record<string, string>;

// Far from the real clock on purpose: any write still on Prisma's clock shows up as 2026.
const NOW = new Date("2027-02-08T09:00:00Z"); // Monday 11:00 in Johannesburg
const LATER = new Date("2027-02-10T10:00:00Z");
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
const at = (row: { createdAt: Date } | null, when = NOW) =>
  expect(row?.createdAt.toISOString()).toBe(when.toISOString());

beforeAll(async () => {
  A = await schoolWithAdmin("CLOCK");
  [principal, hod, parent, ...teachers] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "parent"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
  ]);
  learner = await addLearnerAccount(A.school.id, A.school.slug);
  const s = A.session;
  id.grade = (await createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  const dept = (await createDepartment(s, { name: "Sciences", hodMembershipId: mid(hod) })).id;
  id.c9a = (await createClass(s, { name: "9A", gradeId: id.grade, academicYear: 2027 })).id;
  // Four subjects, four teachers: enough for the daily new-conversation limit.
  const subjects: string[] = [];
  for (const [i, name] of ["Mathematics", "Science", "Geography", "History"].entries()) {
    const subject = (await createSubject(s, { name, departmentId: dept })).id;
    subjects.push(subject);
    const cs = await assignClassSubject(s, {
      classId: id.c9a,
      subjectId: subject,
      teacherMembershipId: mid(teachers[i]),
    });
    if (i === 0) id.cs = cs.id;
  }
  id.maths = subjects[0];
  const term = await createTerm(s, {
    academicYear: 2027,
    number: 1,
    name: "Term 1",
    startDate: "2027-01-11",
    endDate: "2027-03-26",
  });
  id.term = term.id;
  await createTopic(hod.session, {
    termId: term.id,
    subjectId: id.maths,
    gradeId: id.grade,
    week: 1,
    title: "Algebra",
  });
  const period = (n: number, start: string, end: string) =>
    createPeriod(s, { name: `Period ${n}`, sortOrder: n, startTime: start, endTime: end }).then(
      (p) => p.id,
    );
  const p1 = await period(1, "07:45", "08:30");
  const p2 = await period(2, "08:30", "09:15");
  const slot = (m: Member, periodId: string, subjectId: string) =>
    createSlot(s, {
      termId: term.id,
      classId: id.c9a,
      subjectId,
      teacherMembershipId: mid(m),
      periodId,
      day: "MONDAY",
    }).then((x) => x.id);
  id.p1 = await slot(teachers[0], p1, subjects[0]);
  id.p2 = await slot(teachers[1], p2, subjects[1]);
  id.ama = (
    await createLearnerProfile(s, {
      classId: id.c9a,
      firstName: "Ama",
      lastName: "Fictional",
      admissionNumber: "CLK-1",
      membershipId: learner.membershipId,
    })
  ).id;
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parent) });
});

describe("one clock per write: createdAt is the injected now", () => {
  it("lessons, registers, missed work, staff status, relief, pacing notes", async () => {
    const t = teachers[0];
    const lesson = await markLesson(t.session, { slotId: id.p1, status: "done" }, NOW);
    at(await prisma.lessonRecord.findUnique({ where: { id: lesson.id } }));
    await saveRegister(
      t.session,
      { classId: id.c9a, entries: [{ learnerId: id.ama, status: "present" }] },
      NOW,
    );
    at(await prisma.attendanceRecord.findFirst({ where: { learnerId: id.ama } }));
    const work = await recordMissedWork(
      t.session,
      { learnerId: id.ama, classSubjectId: id.cs, title: "Homework", dueDate: "2027-02-08" },
      NOW,
    );
    at(work);
    await setStaffStatus(
      principal.session,
      { membershipId: mid(teachers[1]), status: "approved_leave" },
      NOW,
    );
    at(await prisma.staffStatus.findFirst({ where: { membershipId: mid(teachers[1]) } }));
    at(
      await assignRelief(
        principal.session,
        { slotId: id.p2, reliefMembershipId: mid(teachers[4]) },
        NOW,
      ),
    );
    const note = await addPacingNote(
      hod.session,
      { classSubjectId: id.cs, kind: "comment", body: "How is it going?" },
      NOW,
    );
    at(note);
  });

  it("missed-lesson reports and the lesson record an upheld decision writes", async () => {
    await reportMissedLesson(learner.session, { slotId: id.p1 }, NOW);
    const report = await prisma.missedLessonReport.findFirstOrThrow({
      where: { reporterMembershipId: learner.membershipId },
    });
    at(report);
    const missedCase = await prisma.missedLessonCase.findFirstOrThrow({
      where: { id: report.caseId },
    });
    at(missedCase);
    // Period 2 was never marked: upholding a report about it creates its record.
    await reportMissedLesson(learner.session, { slotId: id.p2 }, NOW);
    const p2Case = await prisma.missedLessonCase.findFirstOrThrow({ where: { slotId: id.p2 } });
    await respondToCase(teachers[1].session, { caseId: p2Case.id, body: "Covered" }, NOW);
    await decideCase(
      hod.session,
      { caseId: p2Case.id, decision: "upheld", note: "Confirmed", recoveryDate: "2027-02-12" },
      LATER,
    );
    at(await prisma.lessonRecord.findFirst({ where: { slotId: id.p2 } }), LATER);
  });

  it("referrals and their log", async () => {
    const r = await createReferral(
      teachers[0].session,
      {
        learnerId: id.ama,
        reason: "Follow up",
        ownerMembershipId: mid(teachers[0]),
        dueDate: "2027-02-20",
      },
      NOW,
    );
    at(r);
    at(
      await addReferralEntry(
        teachers[0].session,
        { referralId: r.id, kind: "action", body: "Called home" },
        LATER,
      ),
      LATER,
    );
  });

  it("notices, acknowledgements, consent forms and answers", async () => {
    const n = await publishNotice(
      principal.session,
      { title: "Sports day", body: "Friday.", audience: "school", requiresAck: true },
      NOW,
    );
    at(n);
    at(await acknowledgeNotice(parent.session, n.id, LATER), LATER);
    const form = await publishConsentRequest(
      principal.session,
      { title: "Trip", body: "A fictional trip." },
      NOW,
    );
    at(form);
    at(
      await recordConsent(
        parent.session,
        { requestId: form.id, learnerId: id.ama, decision: "granted" },
        LATER,
      ),
      LATER,
    );
  });

  it("meeting slots, bookings and rescheduled bookings", async () => {
    const t = teachers[0];
    const s1 = await offerSlot(
      t.session,
      { date: "2027-02-12", startTime: "14:00", endTime: "14:15" },
      NOW,
    );
    const s2 = await offerSlot(
      t.session,
      { date: "2027-02-12", startTime: "14:15", endTime: "14:30" },
      NOW,
    );
    at(s1);
    const booked = await bookAppointment(
      parent.session,
      { slotId: s1.id, learnerId: id.ama, reason: "academic" },
      NOW,
    );
    at(booked);
    at(
      await rescheduleAppointment(
        parent.session,
        { appointmentId: booked.id, slotId: s2.id },
        LATER,
      ),
      LATER,
    );
  });

  it("conversations and messages; the daily limit counts on the same clock", async () => {
    const first = await sendNewMessage(
      parent.session,
      { learnerId: id.ama, staffMembershipId: mid(teachers[0]), body: "Hello" },
      NOW,
    );
    at(await prisma.conversation.findUnique({ where: { id: first.conversationId } }));
    expect(first.message.sentAt.toISOString()).toBe(NOW.toISOString());
    // Before this commit a conversation's createdAt was the real clock, so at an injected 2027
    // date the limit never counted any: it couldn't trigger in tests. Now it does.
    for (const t of teachers.slice(1, MESSAGE_LIMITS.newConversationsPerDay)) {
      await sendNewMessage(
        parent.session,
        { learnerId: id.ama, staffMembershipId: mid(t), body: "Hello" },
        NOW,
      );
    }
    await expect(
      sendNewMessage(
        parent.session,
        { learnerId: id.ama, staffMembershipId: mid(teachers[3]), body: "Hello" },
        NOW,
      ),
    ).rejects.toThrow(/new conversations a day/);
  });

  it("the daily digest's sentAt", async () => {
    // Only the digest is under test: mark the fixture's other outbox items as already emailed, so
    // the dispatcher doesn't send a dozen emails first (slow under a full parallel run).
    const schoolId = A.school.id;
    await prisma.notice.updateMany({ where: { schoolId }, data: { emailedAt: NOW } });
    await prisma.message.updateMany({ where: { schoolId }, data: { notifiedAt: NOW } });
    for (const status of ["requested", "confirmed", "declined", "cancelled"] as const) {
      await prisma.appointment.updateMany({
        where: { schoolId, status },
        data: { notifiedStatus: status },
      });
    }
    for (const status of ["pending", "confirmed"] as const) {
      await prisma.reliefAssignment.updateMany({
        where: { schoolId, status },
        data: { notifiedStatus: status },
      });
    }
    const counts = await dispatchNotifications({ schoolId, now: NOW });
    expect(counts).toMatchObject({ notices: 0, appointments: 0, messages: 0, relief: 0 });
    const digest = await prisma.notificationDigest.findFirstOrThrow({
      where: { schoolId: A.school.id },
    });
    expect(digest.sentAt.toISOString()).toBe(NOW.toISOString());
  });

  it("the audit log is the deliberate exception: Postgres stamps it, never the app", async () => {
    const rows = await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, action: "referral.create" },
      select: { createdAt: true },
    });
    // The write was "made" in 2027; its audit row says when it really happened.
    expect(rows[0].createdAt.getUTCFullYear()).not.toBe(2027);
  });
});
