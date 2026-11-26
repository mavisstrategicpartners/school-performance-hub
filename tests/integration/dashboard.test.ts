import { beforeAll, describe, expect, it } from "vitest";

import { bookAppointment, createSlot as offerSlot } from "@/server/db/appointment";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createTopic } from "@/server/db/curriculumTopic";
import { exportExceptionsCsv, getExceptions, getTrends } from "@/server/db/dashboard";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { linkGuardian } from "@/server/db/guardianLink";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import { markLesson } from "@/server/db/lessonRecord";
import { decideCase, reportMissedLesson } from "@/server/db/missedLesson";
import { createReferral, getReferral, getReferralDraft } from "@/server/db/referral";
import { setStaffStatus } from "@/server/db/relief";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";

import { addLearnerAccount, addMember, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, hodSci: Member, hodLang: Member, teacher: Member, teacher2: Member;
let parent: Member;
const id = {} as Record<string, string>;

// Monday 8 Feb 2027, 11:00 in Johannesburg: term week 5 of a term starting 11 Jan.
const NOW = new Date("2027-02-08T09:00:00Z");
const LAST_WEEK = new Date("2027-02-01T09:00:00Z");
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
const counts = (e: Awaited<ReturnType<typeof getExceptions>>) => ({
  curriculum: e.curriculum.length,
  uncovered: e.uncovered.length,
  verifications: e.verifications.length,
  referrals: e.referrals.length,
  appointments: e.appointments.length,
});

beforeAll(async () => {
  A = await schoolWithAdmin("DB-A");
  B = await schoolWithAdmin("DB-B");
  [principal, hodSci, hodLang, teacher, teacher2, parent] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "hod"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "parent"),
  ]);
  const s = A.session;
  const g9 = (await createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  const sciences = await createDepartment(s, { name: "Sciences", hodMembershipId: mid(hodSci) });
  const languages = await createDepartment(s, {
    name: "Languages",
    hodMembershipId: mid(hodLang),
  });
  const maths = (await createSubject(s, { name: "Mathematics", departmentId: sciences.id })).id;
  const english = (await createSubject(s, { name: "English", departmentId: languages.id })).id;
  const c9a = (await createClass(s, { name: "9A", gradeId: g9, academicYear: 2027 })).id;
  await assignClassSubject(s, {
    classId: c9a,
    subjectId: maths,
    teacherMembershipId: mid(teacher),
  });
  await assignClassSubject(s, {
    classId: c9a,
    subjectId: english,
    teacherMembershipId: mid(teacher2),
  });
  const term = await createTerm(s, {
    academicYear: 2027,
    number: 1,
    name: "Term 1",
    startDate: "2027-01-11",
    endDate: "2027-03-26",
  });
  // Mathematics has a topic every week and none done: red. English has no topics: no alert.
  for (let week = 1; week <= 5; week++) {
    await createTopic(hodSci.session, {
      termId: term.id,
      subjectId: maths,
      gradeId: g9,
      week,
      title: `Maths topic ${week}`,
    });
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
  const slot = (subjectId: string, m: Member, periodId: string) =>
    createSlot(s, {
      termId: term.id,
      classId: c9a,
      subjectId,
      teacherMembershipId: mid(m),
      periodId,
      day: "MONDAY",
    }).then((x) => x.id);
  id.mathsP1 = await slot(maths, teacher, p1.id);
  id.englishP2 = await slot(english, teacher2, p2.id);

  const ama = await addLearnerAccount(A.school.id, A.school.slug);
  id.ama = (
    await createLearnerProfile(s, {
      classId: c9a,
      firstName: "Ama",
      lastName: "Fictional",
      admissionNumber: "DB-1",
      membershipId: ama.membershipId,
    })
  ).id;
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parent) });

  // Today: the English teacher is on leave (uncovered); a learner reports Maths P1 (open case);
  // the Maths teacher marks P1 anyway (a lesson record for the trends).
  await setStaffStatus(
    principal.session,
    { membershipId: mid(teacher2), status: "approved_leave" },
    NOW,
  );
  await reportMissedLesson(ama.session, { slotId: id.mathsP1 }, NOW);
  await markLesson(teacher.session, { slotId: id.mathsP1, status: "done" }, NOW);
  // Last week: a referral due on Friday, now overdue.
  await createReferral(
    teacher.session,
    {
      learnerId: id.ama,
      reason: "Missing homework and absences",
      ownerMembershipId: mid(teacher),
      dueDate: "2027-02-05",
    },
    LAST_WEEK,
  );
  // A meeting request waiting for the Maths teacher.
  const meeting = await offerSlot(
    teacher.session,
    { date: "2027-02-10", startTime: "14:00", endTime: "14:15" },
    NOW,
  );
  await bookAppointment(
    parent.session,
    { slotId: meeting.id, learnerId: id.ama, reason: "academic" },
    NOW,
  );
});

describe("the exceptions dashboard", () => {
  it("the Principal sees all five categories for the whole school", async () => {
    const e = await getExceptions(principal.session, NOW);
    expect(e.scope).toBe("school");
    expect(counts(e)).toEqual({
      curriculum: 1,
      uncovered: 1,
      verifications: 1,
      referrals: 1,
      appointments: 1,
    });
    expect(e.curriculum[0]).toMatchObject({ className: "9A", subjectName: "Mathematics" });
    expect(e.uncovered[0]).toMatchObject({
      subjectName: "English",
      teacherStatus: "approved_leave",
    });
    expect(e.referrals[0]).toMatchObject({ learnerName: "Ama Fictional", daysOverdue: 3 });
    expect(e.appointments[0]).toMatchObject({ date: "2027-02-10", learnerName: "Ama Fictional" });
  });

  it("never names who reported a missed lesson", async () => {
    const e = await getExceptions(principal.session, NOW);
    expect(e.verifications[0]).toMatchObject({ reports: 1 });
    expect(JSON.stringify(e.verifications)).not.toMatch(/Learner|lrn/);
  });

  it("an HOD sees only their own department", async () => {
    const sci = await getExceptions(hodSci.session, NOW);
    expect(sci.scope).toBe("department");
    expect(sci.departments).toEqual(["Sciences"]);
    // Maths (Sciences): red pacing and the report. Not the English lesson. Ama's referral: her
    // class is taught by Sciences. Appointments: only an HOD's own.
    expect(counts(sci)).toEqual({
      curriculum: 1,
      uncovered: 0,
      verifications: 1,
      referrals: 1,
      appointments: 0,
    });
    const lang = await getExceptions(hodLang.session, NOW);
    expect(counts(lang)).toEqual({
      curriculum: 0,
      uncovered: 1,
      verifications: 0,
      referrals: 1,
      appointments: 0,
    });
  });

  it("a Principal in a school with no departments yet sees an empty dashboard, not a refusal", async () => {
    const empty = await addMember(B.session, "principal");
    const e = await getExceptions(empty.session, NOW);
    expect(counts(e)).toEqual({
      curriculum: 0,
      uncovered: 0,
      verifications: 0,
      referrals: 0,
      appointments: 0,
    });
  });

  it("nobody else: not a teacher, a parent, the Admin or another school", async () => {
    for (const s of [teacher.session, parent.session, A.session, B.session]) {
      await expect(getExceptions(s, NOW)).rejects.toThrow(/FORBIDDEN/);
      await expect(getTrends(s, NOW)).rejects.toThrow(/FORBIDDEN/);
    }
  });
});

describe("trends: counts only", () => {
  it("this week's lesson completion, reports and active users", async () => {
    const { weeks } = await getTrends(principal.session, NOW);
    expect(weeks.map((w) => w.week)).toEqual([
      "2027-01-18",
      "2027-01-25",
      "2027-02-01",
      "2027-02-08",
    ]);
    const thisWeek = weeks.at(-1)!;
    expect(thisWeek).toMatchObject({
      lessonsMarked: 1,
      completionRate: 100,
      reports: 1,
      undecided: 1,
      referralsClosed: 0,
      averageDaysToClose: null,
    });
    // The fixture accounts were created and entered the school today (real time), not in 2027.
    expect(JSON.stringify(weeks)).not.toMatch(/Ama|Fictional/);
  });

  it("an HOD's trends cover their department only", async () => {
    const lang = (await getTrends(hodLang.session, NOW)).weeks.at(-1)!;
    expect(lang).toMatchObject({ lessonsMarked: 0, reports: 0, completionRate: null });
  });
});

describe("CSV export", () => {
  it("exports a list in the viewer's scope and audits the export", async () => {
    const { filename, csv } = await exportExceptionsCsv(principal.session, "referrals", NOW);
    expect(filename).toBe("referrals-2027-02-08.csv");
    const [header, row] = csv.trim().split("\r\n");
    expect(header).toBe('"learner","class","owner","dueDate","daysOverdue"');
    expect(row).toContain('"Ama Fictional","9A"');
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { schoolId: A.school.id, action: "dashboard.export" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).toMatchObject({
      actorUserId: principal.session.user.id,
      resourceType: "Dashboard",
    });
    expect(audit.meta).toMatchObject({
      list: "referrals",
      rows: 1,
      format: "csv",
      scope: "school",
    });
  });

  it("an HOD exports their department's list; nobody else can export", async () => {
    const { csv } = await exportExceptionsCsv(hodLang.session, "uncovered", NOW);
    expect(csv).toContain('"English"');
    expect(csv).not.toContain('"Mathematics"');
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        schoolId: A.school.id,
        action: "dashboard.export",
        actorUserId: hodLang.session.user.id,
      },
    });
    expect(audit.meta).toMatchObject({ list: "uncovered", scope: "department" });
    for (const s of [teacher.session, parent.session, A.session]) {
      await expect(exportExceptionsCsv(s, "referrals", NOW)).rejects.toThrow(/FORBIDDEN/);
    }
  });

  it("neutralises spreadsheet formulas in exported text", async () => {
    const { toCsv } = await import("@/lib/csv");
    expect(toCsv(["a"], [["=HYPERLINK(1)"], ["+1"], ['say "hi"']])).toBe(
      '"a"\r\n"\'=HYPERLINK(1)"\r\n"\'+1"\r\n"say ""hi"""\r\n',
    );
  });
});

// ─── Task 2 (week 10): "Start a referral" from detection, always by a person ───

describe("start a referral from detection (human-initiated only)", () => {
  const LATER = new Date("2027-02-10T10:00:00Z"); // after the 48-hour response window
  const AFTER_DUE = new Date("2027-02-15T09:00:00Z");
  const referralCount = () => prisma.referral.count({ where: { schoolId: A.school.id } });

  beforeAll(async () => {
    // Ama: absent on 4 of 10 register days in the window, so red on the risk list.
    const days = [
      "2027-01-25",
      "2027-01-26",
      "2027-01-27",
      "2027-01-28",
      "2027-01-29",
      "2027-02-01",
      "2027-02-02",
      "2027-02-03",
      "2027-02-04",
      "2027-02-05",
    ];
    await prisma.attendanceRecord.createMany({
      data: days.map((date, i) => ({
        schoolId: A.school.id,
        learnerId: id.ama,
        date: new Date(date),
        status: i % 3 === 0 ? ("absent" as const) : ("present" as const),
        recordedByMembershipId: mid(teacher),
      })),
    });
    id.case = (
      await prisma.missedLessonCase.findFirstOrThrow({ where: { slotId: id.mathsP1 } })
    ).id;
    id.mathsCs = (
      await prisma.classSubject.findFirstOrThrow({
        where: { schoolId: A.school.id, subject: { name: "Mathematics" } },
      })
    ).id;
  });

  it("from a red learner: the form is pre-filled, and opening it creates nothing", async () => {
    const before = await referralCount();
    const draft = await getReferralDraft(
      hodSci.session,
      { source: "risk", learnerId: id.ama },
      NOW,
    );
    expect(draft).toMatchObject({ source: "risk", learnerFixed: true, defaultOwner: mid(hodSci) });
    expect(draft.learners).toEqual([expect.objectContaining({ name: "Ama Fictional" })]);
    expect(draft.label).toMatch(/^Learner risk list: At risk \(Absent 4 of 10/);
    expect(draft.reason).toMatch(/Absent 4 of 10/);
    expect(draft.owners.map((o) => o.membershipId)).toContain(mid(teacher));
    expect(await referralCount()).toBe(before);
  });

  it("the HOD submits it with an owner and deadline; once overdue it is on the Principal's list", async () => {
    const r = await createReferral(
      hodSci.session,
      {
        learnerId: id.ama,
        reason: "Absent 4 of 10 days. Please follow up with the family.",
        ownerMembershipId: mid(teacher),
        dueDate: "2027-02-12",
        source: "risk",
      },
      NOW,
    );
    expect(r).toMatchObject({ source: "risk", sourceRef: null });
    expect(r.sourceLabel).toMatch(/^Learner risk list: At risk/);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { resourceId: r.id, action: "referral.create" },
    });
    expect(audit.meta).toMatchObject({ source: "risk" });
    // Not overdue yet; overdue once its due date has passed.
    const onTime = await getExceptions(principal.session, NOW);
    expect(onTime.referrals.map((x) => x.id)).not.toContain(r.id);
    const later = await getExceptions(principal.session, AFTER_DUE);
    expect(later.referrals.find((x) => x.id === r.id)).toMatchObject({
      learnerName: "Ama Fictional",
      daysOverdue: 3,
    });
    // The staff-only source shows on the referral itself.
    expect((await getReferral(principal.session, r.id, NOW)).sourceLabel).toMatch(/Learner risk/);
  });

  it("from a verified report: only once upheld, and the person picks a learner in that class", async () => {
    await expect(
      getReferralDraft(hodSci.session, { source: "verification", sourceRef: id.case }, NOW),
    ).rejects.toThrow(/Only a verified \(upheld\) report/);
    const before = await referralCount();
    await decideCase(
      hodSci.session,
      { caseId: id.case, decision: "upheld", note: "Confirmed", recoveryDate: "2027-02-11" },
      LATER,
    );
    // Upholding changes the lesson record only; it never starts a referral by itself.
    expect(await referralCount()).toBe(before);
    const draft = await getReferralDraft(
      hodSci.session,
      { source: "verification", sourceRef: id.case },
      LATER,
    );
    expect(draft).toMatchObject({
      source: "verification",
      sourceRef: id.case,
      learnerFixed: false,
    });
    expect(draft.label).toMatch(/^Verified missed-lesson report: Mathematics, 9A/);
    expect(draft.learners.map((l) => l.name)).toEqual(["Ama Fictional"]);
    // Never who reported it: the reporter's account name appears nowhere in the draft.
    expect(JSON.stringify(draft)).not.toMatch(/Fictional Learner/);
    const r = await createReferral(
      hodSci.session,
      {
        learnerId: id.ama,
        reason: draft.reason,
        ownerMembershipId: mid(teacher),
        dueDate: "2027-02-20",
        source: "verification",
        sourceRef: id.case,
      },
      LATER,
    );
    expect(r).toMatchObject({ source: "verification", sourceRef: id.case });
  });

  it("from red pacing: pre-filled with the subject, class and teacher", async () => {
    const draft = await getReferralDraft(
      principal.session,
      { source: "pacing", sourceRef: id.mathsCs },
      NOW,
    );
    expect(draft.label).toBe("Curriculum delay: Mathematics, 9A (Fictional teacher)");
    expect(draft.reason).toMatch(/Mathematics, 9A is behind/);
    expect(draft.learners.map((l) => l.name)).toEqual(["Ama Fictional"]);
  });

  it("re-checks the source on submit: scope, existence and class", async () => {
    // The Languages HOD can't use Sciences' pacing or report as a source.
    await expect(
      getReferralDraft(hodLang.session, { source: "pacing", sourceRef: id.mathsCs }, NOW),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      getReferralDraft(hodLang.session, { source: "verification", sourceRef: id.case }, LATER),
    ).rejects.toThrow(/FORBIDDEN/);
    const base = {
      learnerId: id.ama,
      reason: "Follow up please",
      ownerMembershipId: mid(teacher),
      dueDate: "2027-02-20",
    };
    await expect(
      createReferral(hodLang.session, { ...base, source: "pacing", sourceRef: id.mathsCs }, NOW),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      createReferral(principal.session, { ...base, source: "pacing", sourceRef: "nope" }, NOW),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(
      createReferral(principal.session, { ...base, source: "verification" }, NOW),
    ).rejects.toThrow(/NOT_FOUND/);
    // A learner from another class can't be attached to this class's source.
    const g10 = await createGrade(A.session, { name: "Grade 10", sortOrder: 10 });
    const c10 = await createClass(A.session, {
      name: "10A",
      gradeId: g10.id,
      academicYear: 2027,
    });
    const cebo = await createLearnerProfile(A.session, {
      classId: c10.id,
      firstName: "Cebo",
      lastName: "Fictional",
      admissionNumber: "DB-2",
    });
    await expect(
      createReferral(
        principal.session,
        { ...base, learnerId: cebo.id, source: "pacing", sourceRef: id.mathsCs },
        NOW,
      ),
    ).rejects.toThrow(/isn't in the class/);
    // Parents and the Admin can't use these links at all.
    await expect(
      getReferralDraft(parent.session, { source: "risk", learnerId: id.ama }, NOW),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      getReferralDraft(A.session, { source: "pacing", sourceRef: id.mathsCs }, NOW),
    ).rejects.toThrow(/FORBIDDEN/);
  });
});
