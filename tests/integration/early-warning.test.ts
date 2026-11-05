import { beforeAll, describe, expect, it } from "vitest";

import { dbDate } from "@/lib/dates";
import {
  getRegister,
  recordMissedWork,
  resolveMissedWork,
  saveRegister,
} from "@/server/db/attendance";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import {
  addReferralEntry,
  closeReferral,
  createReferral,
  getReferral,
  listReferrals,
} from "@/server/db/referral";
import { getLearnerRisk, getRiskList } from "@/server/db/risk";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";

import { addMember, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, hodSci: Member, hodLang: Member, teacher: Member, teacher2: Member;
const id = {} as Record<string, string>;

// Monday 8 Feb 2027, 11:00 in Johannesburg; the risk window runs 12 Jan – 8 Feb.
const MONDAY = new Date("2027-02-08T09:00:00Z");
const SATURDAY = new Date("2027-02-13T09:00:00Z");
const FRIDAY = new Date("2027-02-12T09:00:00Z");
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
const actions = async (resourceIds: string[]) =>
  (
    await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, resourceId: { in: resourceIds } },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    })
  ).map((a) => a.action);

beforeAll(async () => {
  A = await schoolWithAdmin("EW-A");
  B = await schoolWithAdmin("EW-B");
  [principal, hodSci, hodLang, teacher, teacher2] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "hod"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
  ]);
  const s = A.session;
  const grade = await createGrade(s, { name: "Grade 9", sortOrder: 9 });
  const sciences = await createDepartment(s, { name: "Sciences", hodMembershipId: mid(hodSci) });
  const languages = await createDepartment(s, {
    name: "Languages",
    hodMembershipId: mid(hodLang),
  });
  const maths = (await createSubject(s, { name: "Mathematics", departmentId: sciences.id })).id;
  const english = (await createSubject(s, { name: "English", departmentId: languages.id })).id;
  id.c9a = (await createClass(s, { name: "9A", gradeId: grade.id, academicYear: 2027 })).id;
  id.c9b = (await createClass(s, { name: "9B", gradeId: grade.id, academicYear: 2027 })).id;
  // teacher: 9A Maths. teacher2: 9A English and 9B Maths.
  id.maths9a = (
    await assignClassSubject(s, {
      classId: id.c9a,
      subjectId: maths,
      teacherMembershipId: mid(teacher),
    })
  ).id;
  id.english9a = (
    await assignClassSubject(s, {
      classId: id.c9a,
      subjectId: english,
      teacherMembershipId: mid(teacher2),
    })
  ).id;
  await assignClassSubject(s, {
    classId: id.c9b,
    subjectId: maths,
    teacherMembershipId: mid(teacher2),
  });
  await createTerm(s, {
    academicYear: 2027,
    number: 1,
    name: "Term 1",
    startDate: "2027-01-11",
    endDate: "2027-03-26",
  });
  const enrol = (classId: string, n: string, first: string) =>
    createLearnerProfile(s, {
      classId,
      firstName: first,
      lastName: "Fictional",
      admissionNumber: n,
    }).then((l) => l.id);
  id.ama = await enrol(id.c9a, "EW-1", "Ama");
  id.bongi = await enrol(id.c9a, "EW-2", "Bongi");
  id.cebo = await enrol(id.c9b, "EW-3", "Cebo");

  // Nine earlier school days on the register (written directly): Ama absent on two of them.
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
  ];
  await prisma.attendanceRecord.createMany({
    data: days.flatMap((date) =>
      [id.ama, id.bongi].map((learnerId) => ({
        schoolId: A.school.id,
        learnerId,
        date: dbDate(date),
        status:
          learnerId === id.ama && (date === "2027-01-27" || date === "2027-02-03")
            ? ("absent" as const)
            : ("present" as const),
        recordedByMembershipId: mid(teacher),
      })),
    ),
  });
});

describe("the register", () => {
  it("lists the class with no marks until it's taken", async () => {
    const reg = await getRegister(teacher.session, id.c9a, MONDAY);
    expect(reg).toMatchObject({ date: "2027-02-08", open: true, taken: false });
    expect(reg.learners.map((l) => [l.firstName, l.status])).toEqual([
      ["Ama", null],
      ["Bongi", null],
    ]);
  });

  it("saves, then a retake audits only the changed mark", async () => {
    const all = (ama: "present" | "absent") => ({
      classId: id.c9a,
      entries: [
        { learnerId: id.ama, status: ama },
        { learnerId: id.bongi, status: "present" as const },
      ],
    });
    expect(await saveRegister(teacher.session, all("present"), MONDAY)).toEqual({
      date: "2027-02-08",
      changed: 2,
    });
    expect(await saveRegister(teacher2.session, all("absent"), MONDAY)).toMatchObject({
      changed: 1,
    });
    const today = await prisma.attendanceRecord.findMany({
      where: { schoolId: A.school.id, date: dbDate("2027-02-08") },
      orderBy: { learnerId: "asc" },
    });
    expect(await actions(today.map((r) => r.id))).toEqual([
      "attendance.create",
      "attendance.create",
      "attendance.update",
    ]);
    expect((await getRegister(teacher.session, id.c9a, MONDAY)).taken).toBe(true);
  });

  it("only the class's teachers, only learners in the class, only on a school day", async () => {
    const entry = (learnerId: string) => ({
      classId: id.c9a,
      entries: [{ learnerId, status: "present" as const }],
    });
    await expect(getRegister(teacher.session, id.c9b, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(saveRegister(A.session, entry(id.ama), MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(saveRegister(hodSci.session, entry(id.ama), MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(saveRegister(teacher.session, entry(id.cebo), MONDAY)).rejects.toThrow(
      /NOT_FOUND/,
    );
    await expect(saveRegister(teacher.session, entry(id.ama), SATURDAY)).rejects.toThrow(
      /no school day/,
    );
    await expect(getRegister(B.session, id.c9a, MONDAY)).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("missed work", () => {
  it("the subject's teacher logs it, audited", async () => {
    const work = await recordMissedWork(
      teacher.session,
      {
        learnerId: id.bongi,
        classSubjectId: id.maths9a,
        title: "Homework 3",
        dueDate: "2027-02-01",
      },
      MONDAY,
    );
    await recordMissedWork(
      teacher.session,
      {
        learnerId: id.bongi,
        classSubjectId: id.maths9a,
        title: "Homework 4",
        dueDate: "2027-02-08",
      },
      MONDAY,
    );
    expect(await actions([work.id])).toEqual(["missedWork.create"]);
    id.homework3 = work.id;
  });

  it("not another teacher's subject, not a learner outside the class, not before it's due", async () => {
    const input = {
      learnerId: id.bongi,
      classSubjectId: id.maths9a,
      title: "Homework 5",
      dueDate: "2027-02-08",
    };
    await expect(recordMissedWork(teacher2.session, input, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(recordMissedWork(A.session, input, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(
      recordMissedWork(teacher.session, { ...input, learnerId: id.cebo }, MONDAY),
    ).rejects.toThrow(/isn't in this class/);
    await expect(
      recordMissedWork(teacher.session, { ...input, dueDate: "2027-02-09" }, MONDAY),
    ).rejects.toThrow(/can't be later/);
    await expect(recordMissedWork(B.session, input, MONDAY)).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("the risk list", () => {
  it("red first, with visible reasons", async () => {
    const { learners, window } = await getRiskList(teacher.session, {}, MONDAY);
    expect(window).toEqual({ from: "2027-01-12", to: "2027-02-08" });
    expect(learners.map((l) => [l.name, l.risk, l.reasons])).toEqual([
      ["Ama Fictional", "red", ["Absent 3 of 10 school days (70% attendance)"]],
      ["Bongi Fictional", "amber", ["2 pieces of work not handed in"]],
    ]);
  });

  it("a Teacher sees their classes, an HOD their department's, the Principal all", async () => {
    const classes = async (m: Member) =>
      (await getRiskList(m.session, {}, MONDAY)).classes.map((c) => c.name);
    expect(await classes(teacher)).toEqual(["9A"]);
    expect(await classes(teacher2)).toEqual(["9A", "9B"]);
    expect(await classes(hodSci)).toEqual(["9A", "9B"]);
    expect(await classes(hodLang)).toEqual(["9A"]);
    expect(await classes(principal)).toEqual(["9A", "9B"]);
    const only9b = await getRiskList(principal.session, { classId: id.c9b }, MONDAY);
    expect(only9b.learners.map((l) => [l.name, l.risk])).toEqual([["Cebo Fictional", "green"]]);
  });

  it("never the Admin, nor a class outside the viewer's scope, nor another school", async () => {
    await expect(getRiskList(A.session, {}, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getRiskList(teacher.session, { classId: id.c9b }, MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(getLearnerRisk(teacher.session, id.cebo, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getLearnerRisk(hodLang.session, id.cebo, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getLearnerRisk(A.session, id.ama, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getLearnerRisk(B.session, id.ama, MONDAY)).rejects.toThrow(/NOT_FOUND/);
    await expect(getRiskList(B.session, { classId: id.c9a }, MONDAY)).rejects.toThrow(/FORBIDDEN/);
  });

  it("one learner: attendance, missed work, and what the viewer may log", async () => {
    const ama = await getLearnerRisk(teacher.session, id.ama, MONDAY);
    expect(ama.attendance).toMatchObject({ present: 7, absent: 3, days: 10 });
    expect(ama.attendance.absences.map((a) => a.date)).toEqual([
      "2027-02-08",
      "2027-02-03",
      "2027-01-27",
    ]);
    const mine = await getLearnerRisk(teacher.session, id.bongi, MONDAY);
    expect(mine.loggableSubjects.map((s) => s.name)).toEqual(["Mathematics"]);
    expect(mine.missedWork.every((w) => w.canResolve)).toBe(true);
    const theirs = await getLearnerRisk(teacher2.session, id.bongi, MONDAY);
    expect(theirs.loggableSubjects.map((s) => s.name)).toEqual(["English"]);
    expect(theirs.missedWork.some((w) => w.canResolve)).toBe(false);
  });

  it("resolving missed work stops it counting; once only", async () => {
    await expect(resolveMissedWork(teacher2.session, id.homework3, MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await resolveMissedWork(teacher.session, id.homework3, MONDAY);
    await expect(resolveMissedWork(teacher.session, id.homework3, MONDAY)).rejects.toThrow(
      /already resolved/,
    );
    expect(await actions([id.homework3])).toEqual(["missedWork.create", "missedWork.resolve"]);
    const bongi = await getLearnerRisk(teacher.session, id.bongi, MONDAY);
    expect(bongi).toMatchObject({ risk: "green", reasons: [] });
    expect(bongi.missedWork.find((w) => w.id === id.homework3)).toMatchObject({ resolved: true });
  });
});

describe("referrals", () => {
  it("a Teacher refers their own learner and owns it; audited", async () => {
    const r = await createReferral(
      teacher.session,
      {
        learnerId: id.ama,
        reason: "Absent three times in two weeks",
        ownerMembershipId: mid(teacher),
        dueDate: "2027-02-10",
      },
      MONDAY,
    );
    expect(r).toMatchObject({ status: "open", canRead: true });
    expect(await actions([r.id])).toEqual(["referral.create"]);
    id.amaRef = r.id;
  });

  it("handed to someone else, the Teacher no longer sees it; the owner does", async () => {
    const r = await createReferral(
      teacher.session,
      {
        learnerId: id.bongi,
        reason: "Missed work in maths, check other subjects",
        ownerMembershipId: mid(hodSci),
        dueDate: "2027-02-22",
      },
      MONDAY,
    );
    expect(r.canRead).toBe(false);
    id.bongiRef = r.id;
    await expect(getReferral(teacher.session, r.id, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    const own = await listReferrals(teacher.session, {}, MONDAY);
    expect(own.referrals.map((x) => x.id)).toEqual([id.amaRef]);
    const hod = await listReferrals(hodSci.session, {}, MONDAY);
    expect(hod.referrals.find((x) => x.id === r.id)).toMatchObject({ mine: true });
  });

  it("only in scope, a future due date, a staff owner; never the Admin", async () => {
    const input = {
      learnerId: id.ama,
      reason: "Another referral",
      ownerMembershipId: mid(teacher),
      dueDate: "2027-02-20",
    };
    await expect(
      createReferral(teacher.session, { ...input, dueDate: "2027-02-08" }, MONDAY),
    ).rejects.toThrow(/after today/);
    await expect(
      createReferral(teacher.session, { ...input, learnerId: id.cebo }, MONDAY),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      createReferral(teacher.session, { ...input, ownerMembershipId: mid(A) }, MONDAY),
    ).rejects.toThrow();
    await expect(createReferral(A.session, input, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(listReferrals(A.session, {}, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(createReferral(B.session, input, MONDAY)).rejects.toThrow(/NOT_FOUND/);
    await expect(getReferral(B.session, id.amaRef, MONDAY)).rejects.toThrow(/NOT_FOUND/);
  });

  it("the owner and the Principal log actions; an HOD who can read it can't", async () => {
    const lang = await getReferral(hodLang.session, id.amaRef, MONDAY);
    expect(lang).toMatchObject({ canAct: false, canClose: false });
    expect((await getReferral(principal.session, id.amaRef, MONDAY)).canClose).toBe(true);
    const entry = { referralId: id.amaRef, kind: "parent_contact" as const, body: "Phoned home" };
    await expect(addReferralEntry(hodLang.session, entry)).rejects.toThrow(/FORBIDDEN/);
    await expect(addReferralEntry(teacher2.session, entry)).rejects.toThrow(/FORBIDDEN/);
    const e = await addReferralEntry(teacher.session, entry);
    await addReferralEntry(principal.session, {
      referralId: id.amaRef,
      kind: "action",
      body: "Meeting booked",
    });
    const r = await getReferral(teacher.session, id.amaRef, MONDAY);
    expect(r.entries.map((x) => x.kind)).toEqual(["parent_contact", "action"]);
    expect(await actions([e.id])).toEqual(["referralEntry.create"]);
  });

  it("past its due date it's overdue, at the top of the Principal's list", async () => {
    const { referrals } = await listReferrals(principal.session, {}, FRIDAY);
    expect(referrals.map((r) => [r.id, r.overdue])).toEqual([
      [id.amaRef, true],
      [id.bongiRef, false],
    ]);
  });

  it("closes once with an outcome; closed means no more log entries", async () => {
    const close = { referralId: id.amaRef, outcome: "Attendance back to normal after meeting" };
    await expect(closeReferral(hodLang.session, close, FRIDAY)).rejects.toThrow(/FORBIDDEN/);
    await closeReferral(teacher.session, close, FRIDAY);
    await expect(closeReferral(principal.session, close, FRIDAY)).rejects.toThrow(/already closed/);
    await expect(
      addReferralEntry(teacher.session, { referralId: id.amaRef, kind: "action", body: "More" }),
    ).rejects.toThrow(/closed/);
    const r = await getReferral(principal.session, id.amaRef, FRIDAY);
    expect(r).toMatchObject({ status: "closed", overdue: false, canAct: false, canClose: false });
    expect(await actions([id.amaRef])).toEqual(["referral.create", "referral.close"]);
    // Closed referrals stay listed (recent), after the open ones.
    const { referrals } = await listReferrals(principal.session, {}, FRIDAY);
    expect(referrals.map((x) => x.id)).toEqual([id.bongiRef, id.amaRef]);
  });
});
