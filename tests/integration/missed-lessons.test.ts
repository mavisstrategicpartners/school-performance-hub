import { beforeAll, describe, expect, it } from "vitest";

import { dbDate } from "@/lib/dates";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import { markLesson } from "@/server/db/lessonRecord";
import {
  decideCase,
  getLearnerLessons,
  getMyCases,
  getVerificationQueue,
  reportMissedLesson,
  respondToCase,
} from "@/server/db/missedLesson";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";
import { RESPONSE_WINDOW_HOURS } from "@/server/services/verification";

import { addLearnerAccount, addMember, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
type Learner = Awaited<ReturnType<typeof addLearnerAccount>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, hod: Member, hodLang: Member, teacher: Member;
let ama: Learner, bongi: Learner, other: Learner;
const id = {} as Record<string, string>;

// Monday of week 2 (term starts Monday 11 Jan 2027), 11:00 in Johannesburg: P1–P4 have started,
// P5 (11:30) hasn't.
const MONDAY = new Date("2027-01-18T09:00:00Z");
const LATER = new Date(MONDAY.getTime() + (RESPONSE_WINDOW_HOURS + 1) * 3_600_000);
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
const caseOf = (slotId: string) =>
  prisma.missedLessonCase.findFirstOrThrow({ where: { slotId, date: dbDate("2027-01-18") } });

beforeAll(async () => {
  A = await schoolWithAdmin("MLR-A");
  B = await schoolWithAdmin("MLR-B");
  [principal, hod, hodLang, teacher] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "hod"),
    addMember(A.session, "teacher"),
  ]);
  const s = A.session;
  const grade = await createGrade(s, { name: "Grade 9", sortOrder: 9 });
  const sciences = await createDepartment(s, { name: "Sciences", hodMembershipId: mid(hod) });
  const languages = await createDepartment(s, { name: "Languages", hodMembershipId: mid(hodLang) });
  id.maths = (await createSubject(s, { name: "Mathematics", departmentId: sciences.id })).id;
  id.science = (await createSubject(s, { name: "Natural Sciences", departmentId: sciences.id })).id;
  id.english = (await createSubject(s, { name: "English", departmentId: languages.id })).id;
  id.c9a = (await createClass(s, { name: "9A", gradeId: grade.id, academicYear: 2027 })).id;
  id.c9b = (await createClass(s, { name: "9B", gradeId: grade.id, academicYear: 2027 })).id;
  await assignClassSubject(s, {
    classId: id.c9a,
    subjectId: id.maths,
    teacherMembershipId: mid(teacher),
  });
  await assignClassSubject(s, {
    classId: id.c9a,
    subjectId: id.science,
    teacherMembershipId: mid(teacher),
  });
  // The Sciences HOD also teaches English (Languages) in 9A.
  await assignClassSubject(s, {
    classId: id.c9a,
    subjectId: id.english,
    teacherMembershipId: mid(hod),
  });
  await assignClassSubject(s, {
    classId: id.c9b,
    subjectId: id.maths,
    teacherMembershipId: mid(teacher),
  });
  id.term = (
    await createTerm(s, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: "2027-01-11",
      endDate: "2027-03-26",
    })
  ).id;
  const times = [
    ["07:45", "08:30"],
    ["08:30", "09:15"],
    ["09:15", "10:00"],
    ["10:00", "10:45"],
    ["11:30", "12:15"],
  ];
  const periods: { id: string }[] = [];
  for (const [i, [start, end]] of times.entries()) {
    periods.push(
      await createPeriod(s, {
        name: `Period ${i + 1}`,
        sortOrder: i + 1,
        startTime: start,
        endTime: end,
      }),
    );
  }
  const slot = (classId: string, subjectId: string, m: Member, p: number) =>
    createSlot(s, {
      termId: id.term,
      classId,
      subjectId,
      teacherMembershipId: mid(m),
      periodId: periods[p - 1].id,
      day: "MONDAY",
    }).then((x) => x.id);
  id.p1 = await slot(id.c9a, id.maths, teacher, 1);
  id.p2 = await slot(id.c9a, id.english, hod, 2);
  id.p3 = await slot(id.c9a, id.science, teacher, 3);
  id.p4 = await slot(id.c9a, id.maths, teacher, 4);
  id.p5 = await slot(id.c9a, id.science, teacher, 5);
  id.b1 = await slot(id.c9b, id.maths, teacher, 2);

  [ama, bongi, other] = await Promise.all([
    addLearnerAccount(A.school.id, A.school.slug),
    addLearnerAccount(A.school.id, A.school.slug),
    addLearnerAccount(A.school.id, A.school.slug),
  ]);
  const enrol = (l: Learner, classId: string, n: string, first: string) =>
    createLearnerProfile(s, {
      classId,
      firstName: first,
      lastName: "Fictional",
      admissionNumber: n,
      membershipId: l.membershipId,
    });
  await enrol(ama, id.c9a, "MLR-1", "Ama");
  await enrol(bongi, id.c9a, "MLR-2", "Bongi");
  await enrol(other, id.c9b, "MLR-3", "Other");

  // The teacher marked P1 done before anyone reported it.
  await markLesson(teacher.session, { slotId: id.p1, status: "done" }, MONDAY);
});

describe("learner reports", () => {
  it("the first report opens a case; another learner's report joins it (grouped); audited", async () => {
    const first = await reportMissedLesson(ama.session, { slotId: id.p1 }, MONDAY);
    const second = await reportMissedLesson(bongi.session, { slotId: id.p1 }, MONDAY);
    expect(second.caseId).toBe(first.caseId);
    const c = await caseOf(id.p1);
    expect(c).toMatchObject({ status: "open", teacherMembershipId: mid(teacher) });
    const actions = await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, resourceId: { in: [c.id, first.id, second.id] } },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    });
    expect(actions.map((a) => a.action)).toEqual([
      "missedLessonCase.open",
      "missedLessonReport.create",
      "missedLessonReport.create",
    ]);
  });

  it("one report per learner per lesson", async () => {
    await expect(reportMissedLesson(ama.session, { slotId: id.p1 }, MONDAY)).rejects.toThrow();
    expect(
      await prisma.missedLessonReport.count({ where: { caseId: (await caseOf(id.p1)).id } }),
    ).toBe(2);
  });

  it("only own class, only once the lesson has started, never staff or another school", async () => {
    await expect(reportMissedLesson(ama.session, { slotId: id.b1 }, MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(reportMissedLesson(ama.session, { slotId: id.p5 }, MONDAY)).rejects.toThrow(
      /once it has started/,
    );
    await expect(reportMissedLesson(teacher.session, { slotId: id.p1 }, MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(reportMissedLesson(B.session, { slotId: id.p1 }, MONDAY)).rejects.toThrow(
      /NOT_FOUND/,
    );
    // Tuesday: P1 is a Monday lesson.
    const tuesday = new Date("2027-01-19T09:00:00Z");
    await expect(reportMissedLesson(ama.session, { slotId: id.p3 }, tuesday)).rejects.toThrow(
      /isn't on your timetable today/,
    );
  });

  it("rate-limited per learner per day", async () => {
    await reportMissedLesson(ama.session, { slotId: id.p2 }, MONDAY);
    await reportMissedLesson(ama.session, { slotId: id.p3 }, MONDAY);
    await expect(reportMissedLesson(ama.session, { slotId: id.p4 }, MONDAY)).rejects.toThrow(
      /today's limit of 3/,
    );
    const view = await getLearnerLessons(ama.session, MONDAY);
    expect(view.reportsToday).toBe(3);
    expect(view.lessons.find((l) => l.id === id.p4)).toMatchObject({ canReport: false });
    expect(view.lessons.find((l) => l.id === id.p1)).toMatchObject({
      reported: true,
      canReport: false,
    });
    // The learner sees their reports' status only.
    expect(view.reports.map((r) => r.status)).toEqual([
      "Under review",
      "Under review",
      "Under review",
    ]);
    expect(JSON.stringify(view)).not.toContain("teacher");
  });
});

describe("the teacher's view and right of response", () => {
  it("shows the count and the slot, never who reported (G-01)", async () => {
    const cases = await getMyCases(teacher.session, MONDAY);
    const p1 = cases.find((c) => c.subjectName === "Mathematics")!;
    expect(p1).toMatchObject({ reports: 2, status: "open", canRespond: true });
    const json = JSON.stringify(cases);
    expect(json).not.toMatch(/Ama|Bongi|Learner|reporter/i);
  });

  it("an HOD sees reports about their own lesson here, even in another department", async () => {
    const cases = await getMyCases(hod.session, MONDAY);
    expect(cases.map((c) => c.subjectName)).toEqual(["English"]);
    expect(JSON.stringify(cases)).not.toMatch(/Ama|Learner/);
  });

  it("a marked lesson that learners reported can't be re-marked by the teacher", async () => {
    await expect(
      markLesson(
        teacher.session,
        { slotId: id.p1, status: "not_done", reason: "absent", recoveryDate: "2027-01-20" },
        MONDAY,
      ),
    ).rejects.toThrow(/only change through verification/);
  });

  it("the teacher responds once; nobody else can", async () => {
    const c = await caseOf(id.p1);
    await expect(
      respondToCase(hod.session, { caseId: c.id, body: "Not mine" }, MONDAY),
    ).rejects.toThrow(/FORBIDDEN/);
    await respondToCase(
      teacher.session,
      { caseId: c.id, body: "We had a fire drill; the lesson was cut short." },
      MONDAY,
    );
    await expect(
      respondToCase(teacher.session, { caseId: c.id, body: "Again" }, MONDAY),
    ).rejects.toThrow(/already responded/);
  });
});

describe("verification", () => {
  it("the HOD's queue: own department with reporters' names, never their own lesson", async () => {
    const { cases } = await getVerificationQueue(hod.session, MONDAY);
    expect(cases.map((c) => c.subjectName).sort()).toEqual(["Mathematics", "Natural Sciences"]);
    const p1 = cases.find((c) => c.subjectName === "Mathematics")!;
    expect(p1.reporters).toHaveLength(2);
    expect(p1.record).toMatchObject({ status: "done" });
    expect(p1.response).toMatch(/fire drill/);
    expect(p1.canDecide).toBe(true);
    // No response yet on Natural Sciences, so the HOD waits.
    const p3 = cases.find((c) => c.subjectName === "Natural Sciences")!;
    expect(p3).toMatchObject({ canDecide: false, awaitingResponse: true });
  });

  it("the Principal sees every case, including the one about the HOD; others can't", async () => {
    const { cases } = await getVerificationQueue(principal.session, MONDAY);
    expect(cases.map((c) => c.subjectName).sort()).toEqual([
      "English",
      "Mathematics",
      "Natural Sciences",
    ]);
    await expect(getVerificationQueue(teacher.session, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getVerificationQueue(A.session, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getVerificationQueue(hodLang.session, MONDAY)).resolves.toMatchObject({
      cases: [expect.objectContaining({ subjectName: "English" })],
    });
  });

  it("nobody decides their own lesson; teachers and the Admin never decide", async () => {
    const english = await caseOf(id.p2);
    const input = { caseId: english.id, decision: "dismissed" as const, note: "Took place" };
    await expect(decideCase(hod.session, input, LATER)).rejects.toThrow(/FORBIDDEN/);
    const p1 = await caseOf(id.p1);
    const p1Input = { caseId: p1.id, decision: "dismissed" as const, note: "Took place" };
    await expect(decideCase(teacher.session, p1Input, LATER)).rejects.toThrow(/FORBIDDEN/);
    await expect(decideCase(A.session, p1Input, LATER)).rejects.toThrow(/FORBIDDEN/);
    await expect(decideCase(B.session, p1Input, LATER)).rejects.toThrow(/NOT_FOUND/);
  });

  it("waits for the teacher's response until the window closes", async () => {
    const p3 = await caseOf(id.p3);
    const input = { caseId: p3.id, decision: "dismissed" as const, note: "Register shows it ran" };
    await expect(decideCase(hod.session, input, MONDAY)).rejects.toThrow(/can still respond/);
    // After the window, without a response: dismissed, and the (unmarked) record stays absent.
    await decideCase(hod.session, input, LATER);
    expect(await caseOf(id.p3)).toMatchObject({ status: "dismissed" });
    expect(
      await prisma.lessonRecord.count({ where: { slotId: id.p3, date: dbDate("2027-01-18") } }),
    ).toBe(0);
  });

  it("upheld is the only path that changes the lesson record, audited with the decision", async () => {
    const p1 = await caseOf(id.p1);
    await expect(
      decideCase(hod.session, { caseId: p1.id, decision: "upheld", note: "Confirmed" }, LATER),
    ).rejects.toThrow(/recovery date/);
    await decideCase(
      hod.session,
      {
        caseId: p1.id,
        decision: "upheld",
        note: "Drill took the whole period",
        recoveryDate: "2027-01-22",
      },
      LATER,
    );
    const record = await prisma.lessonRecord.findFirstOrThrow({
      where: { slotId: id.p1, date: dbDate("2027-01-18") },
    });
    expect(record).toMatchObject({
      status: "not_done",
      reason: "other",
      reasonNote: "Verified missed-lesson report",
      recordedByMembershipId: mid(hod),
    });
    const rows = await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, resourceId: { in: [p1.id, record.id] } },
      orderBy: { createdAt: "asc" },
      select: { action: true, meta: true },
    });
    expect(rows.map((r) => r.action)).toEqual([
      "lessonRecord.create",
      "missedLessonCase.open",
      "missedLessonCase.respond",
      "lessonRecord.update",
      "missedLessonCase.uphold",
    ]);
    expect(rows[3].meta).toMatchObject({ missedLessonCaseId: p1.id });
    // Decided once only; the learner sees "Reviewed"; no new reports on a reviewed lesson.
    await expect(
      decideCase(principal.session, { caseId: p1.id, decision: "dismissed", note: "x2" }, LATER),
    ).rejects.toThrow(/already decided/);
    const view = await getLearnerLessons(bongi.session, MONDAY);
    expect(view.reports[0].status).toBe("Reviewed");
  });

  it("flags a teacher with repeated upheld cases, for review only", async () => {
    // Two more upheld cases for the teacher in the last 28 days (written directly).
    for (const [slotId, date] of [
      [id.p4, "2027-01-11"],
      [id.p5, "2027-01-11"],
    ]) {
      await prisma.missedLessonCase.create({
        data: {
          schoolId: A.school.id,
          slotId,
          date: dbDate(date),
          teacherMembershipId: mid(teacher),
          status: "upheld",
          decidedByMembershipId: mid(hod),
          decisionNote: "Fixture",
          decidedAt: MONDAY,
        },
      });
    }
    const { flags } = await getVerificationQueue(hod.session, LATER);
    expect(flags).toEqual([
      expect.objectContaining({ teacherMembershipId: mid(teacher), upheld: 3 }),
    ]);
    // The flag changes nothing on its own: the teacher's membership is untouched.
    expect(
      await prisma.membership.findUniqueOrThrow({ where: { id: mid(teacher) } }),
    ).toMatchObject({ status: "active", role: "teacher" });
  });
});
