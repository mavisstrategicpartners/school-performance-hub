import { beforeAll, describe, expect, it } from "vitest";

import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createTopic } from "@/server/db/curriculumTopic";
import { exportExceptionsCsv, getExceptions } from "@/server/db/dashboard";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { linkGuardian } from "@/server/db/guardianLink";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import { getTodaysLessons, markLesson } from "@/server/db/lessonRecord";
import {
  decideCase,
  getMyCases,
  reportMissedLesson,
  respondToCase,
} from "@/server/db/missedLesson";
import { addPacingNote, getDepartmentPacing } from "@/server/db/pacing";
import { getMyChildrenOverview } from "@/server/db/parentView";
import { closeReferral, createReferral, getReferralDraft } from "@/server/db/referral";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";

import { addLearnerAccount, addMember, schoolWithAdmin } from "../helpers/fixtures";

// Week 10, Task 5: the whole accountability loop with fictional data, through the real data layer:
//   Teacher marks a lesson → HOD reviews pace → Learner reports a missed lesson → Teacher responds →
//   HOD verifies → a referral is started from the verified report (by a person) → it goes overdue
//   and the Principal sees it on the exceptions dashboard → CSV export audited → owner closes it
//   with an outcome → the Parent sees the outcome.
// Every step is audited, the teacher never learns who reported, nothing is automatic.

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, hod: Member, teacher: Member, parent: Member;
let ama: Awaited<ReturnType<typeof addLearnerAccount>>;
const id = {} as Record<string, string>;

// Monday 8 Feb 2027 (term week 5), 11:00 in Johannesburg; then a week later.
const MONDAY = new Date("2027-02-08T09:00:00Z");
const NEXT_MONDAY = new Date("2027-02-15T09:00:00Z");
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
// Every audit row this school wrote after `afterSeq`, in insertion order (AuditLog.seq: rows from
// one transaction share createdAt, so createdAt can't order them).
const auditSince = (afterSeq: bigint) =>
  prisma.auditLog.findMany({
    where: { schoolId: A.school.id, seq: { gt: afterSeq } },
    orderBy: { seq: "asc" },
    select: { action: true, actorUserId: true, resourceId: true, after: true, meta: true },
  });

beforeAll(async () => {
  A = await schoolWithAdmin("LOOP");
  [principal, hod, teacher, parent] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "teacher"),
    addMember(A.session, "parent"),
  ]);
  ama = await addLearnerAccount(A.school.id, A.school.slug);
  const s = A.session;
  const g9 = (await createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  const dept = (await createDepartment(s, { name: "Sciences", hodMembershipId: mid(hod) })).id;
  const maths = (await createSubject(s, { name: "Mathematics", departmentId: dept })).id;
  const c9a = (await createClass(s, { name: "9A", gradeId: g9, academicYear: 2027 })).id;
  id.cs = (
    await assignClassSubject(s, {
      classId: c9a,
      subjectId: maths,
      teacherMembershipId: mid(teacher),
    })
  ).id;
  const term = await createTerm(s, {
    academicYear: 2027,
    number: 1,
    name: "Term 1",
    startDate: "2027-01-11",
    endDate: "2027-03-26",
  });
  for (let week = 1; week <= 5; week++) {
    id[`topic${week}`] = (
      await createTopic(hod.session, {
        termId: term.id,
        subjectId: maths,
        gradeId: g9,
        week,
        title: `Maths topic ${week}`,
      })
    ).id;
  }
  const p1 = await createPeriod(s, {
    name: "Period 1",
    sortOrder: 1,
    startTime: "07:45",
    endTime: "08:30",
  });
  const p2 = await createPeriod(s, {
    name: "Period 2",
    sortOrder: 2,
    startTime: "08:30",
    endTime: "09:15",
  });
  const slot = (periodId: string) =>
    createSlot(s, {
      termId: term.id,
      classId: c9a,
      subjectId: maths,
      teacherMembershipId: mid(teacher),
      periodId,
      day: "MONDAY",
    }).then((x) => x.id);
  id.p1 = await slot(p1.id);
  id.p2 = await slot(p2.id);
  id.ama = (
    await createLearnerProfile(s, {
      classId: c9a,
      firstName: "Ama",
      lastName: "Fictional",
      admissionNumber: "LOOP-1",
      membershipId: ama.membershipId,
    })
  ).id;
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parent) });
});

describe("the accountability loop, end to end", () => {
  // The audit log's position before the loop starts (after the fixture's own setup rows).
  let startSeq = BigInt(0);
  beforeAll(async () => {
    const last = await prisma.auditLog.aggregate({
      where: { schoolId: A.school.id },
      _max: { seq: true },
    });
    startSeq = last._max.seq ?? BigInt(0);
  });

  it("1. the teacher marks today's lesson", async () => {
    const today = await getTodaysLessons(teacher.session, MONDAY);
    expect(today.lessons.map((l) => l.id).sort()).toEqual([id.p1, id.p2].sort());
    await markLesson(
      teacher.session,
      { slotId: id.p1, status: "done", topicId: id.topic1 },
      MONDAY,
    );
  });

  it("2. the HOD reviews pace: Mathematics 9A is red, and they comment", async () => {
    const pacing = await getDepartmentPacing(hod.session, undefined, MONDAY);
    expect(pacing.rows[0]).toMatchObject({ id: id.cs, alert: "red", done: 1 });
    await addPacingNote(
      hod.session,
      { classSubjectId: id.cs, kind: "comment", body: "Behind plan: what support do you need?" },
      MONDAY,
    );
    // The Principal sees the same delay on the exceptions dashboard.
    const e = await getExceptions(principal.session, MONDAY);
    expect(e.curriculum.map((r) => r.id)).toEqual([id.cs]);
  });

  it("3. a learner reports that a lesson did not take place; the teacher never sees who", async () => {
    await reportMissedLesson(ama.session, { slotId: id.p2 }, MONDAY);
    const cases = await getMyCases(teacher.session, MONDAY);
    expect(cases).toEqual([expect.objectContaining({ reports: 1, status: "open" })]);
    expect(JSON.stringify(cases)).not.toMatch(/Ama|Learner/);
    id.case = cases[0].id;
  });

  it("4. the teacher responds; the HOD verifies (upheld); nothing is created automatically", async () => {
    await respondToCase(
      teacher.session,
      { caseId: id.case, body: "I was called to a parent meeting." },
      MONDAY,
    );
    const referralsBefore = await prisma.referral.count({ where: { schoolId: A.school.id } });
    await decideCase(
      hod.session,
      { caseId: id.case, decision: "upheld", note: "Confirmed", recoveryDate: "2027-02-10" },
      MONDAY,
    );
    expect(await prisma.referral.count({ where: { schoolId: A.school.id } })).toBe(referralsBefore);
    // The teacher's membership is untouched: no automatic discipline.
    expect(
      await prisma.membership.findUniqueOrThrow({ where: { id: mid(teacher) } }),
    ).toMatchObject({ status: "active", role: "teacher" });
  });

  it("5. the HOD starts a referral from the verified report, choosing learner, owner and due date", async () => {
    const draft = await getReferralDraft(
      hod.session,
      { source: "verification", sourceRef: id.case },
      MONDAY,
    );
    expect(draft.learners.map((l) => l.name)).toEqual(["Ama Fictional"]);
    const r = await createReferral(
      hod.session,
      {
        learnerId: id.ama,
        reason: draft.reason,
        ownerMembershipId: mid(teacher),
        dueDate: "2027-02-12",
        source: "verification",
        sourceRef: id.case,
      },
      MONDAY,
    );
    expect(r).toMatchObject({ source: "verification", sourceRef: id.case, status: "open" });
    id.referral = r.id;
  });

  it("6. past its due date, the Principal sees it on the dashboard and exports the list (audited)", async () => {
    const e = await getExceptions(principal.session, NEXT_MONDAY);
    expect(e.referrals).toEqual([
      expect.objectContaining({ id: id.referral, learnerName: "Ama Fictional", daysOverdue: 3 }),
    ]);
    const { csv } = await exportExceptionsCsv(principal.session, "referrals", NEXT_MONDAY);
    expect(csv).toContain('"Ama Fictional"');
  });

  it("7. the owner closes it with an outcome; the parent sees the outcome, not staff text", async () => {
    await closeReferral(
      teacher.session,
      { referralId: id.referral, outcome: "Ama has caught up on the missed lesson's work." },
      NEXT_MONDAY,
    );
    const [child] = await getMyChildrenOverview(parent.session, NEXT_MONDAY);
    expect(child.referrals).toEqual([
      expect.objectContaining({
        status: "closed",
        outcome: "Ama has caught up on the missed lesson's work.",
      }),
    ]);
    expect(JSON.stringify(child)).not.toMatch(/did not take place|Verified|parent meeting/);
    // Leadership's overdue list is clear again.
    expect((await getExceptions(principal.session, NEXT_MONDAY)).referrals).toEqual([]);
  });

  it("8. the full audit log of the loop, exactly, in order, with who did each step", async () => {
    const rows = await auditSince(startSeq);
    const by = (m: Member | { session: { user: { id: string } } }) => m.session.user.id;
    // Every row the loop wrote and nothing else: [action, who].
    expect(rows.map((r) => [r.action, r.actorUserId])).toEqual([
      ["lessonRecord.create", by(teacher)], // 1. the teacher marks Period 1
      ["pacing.comment", by(hod)], // 2. the HOD comments on red pacing
      ["missedLessonCase.open", by(ama)], // 3. the first report opens a case…
      ["missedLessonReport.create", by(ama)], //   …and the report itself
      ["missedLessonCase.respond", by(teacher)], // 4. the teacher responds
      ["lessonRecord.create", by(hod)], //   upholding records Period 2 as not done…
      ["missedLessonCase.uphold", by(hod)], //   …then the decision itself
      ["referral.create", by(hod)], // 5. the HOD starts the referral
      ["dashboard.export", by(principal)], // 6. the Principal exports the overdue list
      ["referral.close", by(teacher)], // 7. the owner closes it
    ]);
    // Who picked whom: the HOD chose Ama, from the verified report, owned by the teacher.
    const created = rows.find((r) => r.action === "referral.create")!;
    expect(created.after).toMatchObject({
      learnerId: id.ama,
      ownerMembershipId: mid(teacher),
      createdByMembershipId: mid(hod),
      source: "verification",
      sourceRef: id.case,
    });
    expect(created.meta).toMatchObject({ source: "verification", sourceRef: id.case });
    // The export is itself audited, with what was exported.
    expect(rows.find((r) => r.action === "dashboard.export")!.meta).toMatchObject({
      list: "referrals",
      rows: 1,
      scope: "school",
    });
  });
});
