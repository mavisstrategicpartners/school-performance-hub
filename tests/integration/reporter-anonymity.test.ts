import { beforeAll, describe, expect, it } from "vitest";

import { listAuditLog } from "@/server/db/auditLog";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { exportExceptionsCsv, getExceptions } from "@/server/db/dashboard";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import {
  decideCase,
  getMyCases,
  getVerificationQueue,
  reportMissedLesson,
  respondToCase,
} from "@/server/db/missedLesson";
import { dispatchNotifications } from "@/server/db/notify";
import { getReferralDraft } from "@/server/db/referral";
import { assignRelief, setStaffStatus } from "@/server/db/relief";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";

import { addLearnerAccount, addMember, schoolWithAdmin } from "../helpers/fixtures";

// Week 10 hardening, safety invariant: a learner who reports a missed lesson is never identifiable
// to the teacher, in any view, log, email or export (G-01). Also for an HOD reported about their
// own lesson. The email check proves its harness is live first: in the same fixture, the reported
// teacher does receive an email (a relief assignment), and no email anywhere names the reporter.

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, hod: Member, teacher: Member, absent: Member;
let reporter: Awaited<ReturnType<typeof addLearnerAccount>>;
const id = {} as Record<string, string>;
let identifiers: string[];

const MONDAY = new Date("2027-02-08T09:00:00Z"); // 11:00 in Johannesburg
const LATER = new Date("2027-02-10T10:00:00Z"); // after the 48-hour response window
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
const MAILPIT = "http://localhost:8025/api/v1";

async function mailFor(to: string) {
  const res = await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  const list = (await res.json()) as { messages: { ID: string; Subject: string }[] };
  return Promise.all(
    list.messages.map(async (m) => {
      const full = (await (await fetch(`${MAILPIT}/message/${m.ID}`)).json()) as {
        Subject: string;
        Text: string;
        HTML: string;
      };
      return `${full.Subject}\n${full.Text}\n${full.HTML}`;
    }),
  );
}

const named = (value: unknown) =>
  identifiers.filter((x) => JSON.stringify(value ?? null).includes(x));

beforeAll(async () => {
  A = await schoolWithAdmin("ANON");
  [principal, hod, teacher, absent] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
  ]);
  reporter = await addLearnerAccount(A.school.id, A.school.slug);
  const s = A.session;
  const g9 = (await createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  const dept = (await createDepartment(s, { name: "Sciences", hodMembershipId: mid(hod) })).id;
  const maths = (await createSubject(s, { name: "Mathematics", departmentId: dept })).id;
  const science = (await createSubject(s, { name: "Science", departmentId: dept })).id;
  const c9a = (await createClass(s, { name: "9A", gradeId: g9, academicYear: 2027 })).id;
  const c9b = (await createClass(s, { name: "9B", gradeId: g9, academicYear: 2027 })).id;
  await assignClassSubject(s, {
    classId: c9a,
    subjectId: maths,
    teacherMembershipId: mid(teacher),
  });
  // The HOD teaches in their own department: reports about their lesson go to the Principal.
  await assignClassSubject(s, { classId: c9a, subjectId: science, teacherMembershipId: mid(hod) });
  await assignClassSubject(s, { classId: c9b, subjectId: maths, teacherMembershipId: mid(absent) });
  const term = await createTerm(s, {
    academicYear: 2027,
    number: 1,
    name: "Term 1",
    startDate: "2027-01-11",
    endDate: "2027-03-26",
  });
  const period = (n: number, start: string, end: string) =>
    createPeriod(s, { name: `Period ${n}`, sortOrder: n, startTime: start, endTime: end }).then(
      (p) => p.id,
    );
  const p1 = await period(1, "07:45", "08:30");
  const p2 = await period(2, "08:30", "09:15");
  const slot = (classId: string, subjectId: string, m: Member, periodId: string) =>
    createSlot(s, {
      termId: term.id,
      classId,
      subjectId,
      teacherMembershipId: mid(m),
      periodId,
      day: "MONDAY",
    }).then((x) => x.id);
  id.mathsP1 = await slot(c9a, maths, teacher, p1);
  id.scienceP2 = await slot(c9a, science, hod, p2);
  id.absentP2 = await slot(c9b, maths, absent, p2);
  const profile = await createLearnerProfile(s, {
    classId: c9a,
    firstName: "Reporter",
    lastName: "Anonymous",
    admissionNumber: "ANON-1",
    membershipId: reporter.membershipId,
  });
  const user = await prisma.user.findFirstOrThrow({ where: { username: reporter.username } });
  // Everything that could identify the reporter.
  identifiers = [
    reporter.username,
    user.name,
    user.id,
    user.email,
    reporter.membershipId,
    profile.id,
    "Reporter",
    "ANON-1",
  ];

  await reportMissedLesson(reporter.session, { slotId: id.mathsP1 }, MONDAY);
  await reportMissedLesson(reporter.session, { slotId: id.scienceP2 }, MONDAY);
  const cases = await prisma.missedLessonCase.findMany({
    where: { schoolId: A.school.id },
    select: { id: true, slotId: true },
  });
  id.mathsCase = cases.find((c) => c.slotId === id.mathsP1)!.id;
  id.scienceCase = cases.find((c) => c.slotId === id.scienceP2)!.id;
  await respondToCase(teacher.session, { caseId: id.mathsCase, body: "It happened." }, MONDAY);
});

describe("a reporter is never identifiable to the teacher", () => {
  it("views: the teacher's own reports and dashboard pages show a count, never who", async () => {
    const cases = await getMyCases(teacher.session, MONDAY);
    expect(cases).toEqual([expect.objectContaining({ reports: 1 })]);
    expect(named(cases)).toEqual([]);
    // A teacher has no verification queue or exceptions dashboard at all.
    await expect(getVerificationQueue(teacher.session, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getExceptions(teacher.session, MONDAY)).rejects.toThrow(/FORBIDDEN/);
  });

  it("views: an HOD reported about their own lesson sees it without names, never in their queue", async () => {
    const own = await getMyCases(hod.session, MONDAY);
    expect(own.map((c) => c.id)).toEqual([id.scienceCase]);
    expect(named(own)).toEqual([]);
    const queue = await getVerificationQueue(hod.session, MONDAY);
    expect(queue.cases.map((c) => c.id)).not.toContain(id.scienceCase);
    const dash = await getExceptions(hod.session, MONDAY);
    expect(dash.verifications.map((v) => v.id)).not.toContain(id.scienceCase);
    expect(named(dash)).toEqual([]);
  });

  it("log: the audit log is closed to teachers", async () => {
    await expect(listAuditLog(teacher.session)).rejects.toThrow(/FORBIDDEN/);
  });

  it("export: the teacher can't export; leadership's exports carry counts, never names", async () => {
    await expect(exportExceptionsCsv(teacher.session, "verifications", MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    const { csv } = await exportExceptionsCsv(principal.session, "verifications", MONDAY);
    expect(csv).toContain('"Mathematics"');
    expect(named(csv)).toEqual([]);
    const hodCsv = await exportExceptionsCsv(hod.session, "verifications", MONDAY);
    expect(named(hodCsv.csv)).toEqual([]);
  });

  it("follow-up: a referral started from the verified report never names the reporter", async () => {
    await decideCase(
      hod.session,
      { caseId: id.mathsCase, decision: "upheld", note: "Confirmed", recoveryDate: "2027-02-11" },
      LATER,
    );
    const draft = await getReferralDraft(
      hod.session,
      { source: "verification", sourceRef: id.mathsCase },
      LATER,
    );
    // The learner list is the class (the person picks one); it is not "who reported", and the
    // label and reason say nothing about reporters.
    expect(named(draft.label)).toEqual([]);
    expect(named(draft.reason)).toEqual([]);
  });

  it("email: the harness is live (the teacher gets a relief email), and no email names the reporter", async () => {
    // Live: the reported teacher is assigned relief, and that email does arrive.
    await setStaffStatus(
      principal.session,
      { membershipId: mid(absent), status: "approved_leave" },
      MONDAY,
    );
    await assignRelief(
      principal.session,
      { slotId: id.absentP2, reliefMembershipId: mid(teacher) },
      MONDAY,
    );
    const counts = await dispatchNotifications({ schoolId: A.school.id, now: MONDAY });
    expect(counts.relief).toBe(1);
    let mail: string[] = [];
    for (let i = 0; i < 40 && mail.length === 0; i++) {
      mail = await mailFor(teacher.email);
      if (mail.length === 0) await new Promise((r) => setTimeout(r, 250));
    }
    expect(mail.some((m) => /relief lesson assigned/.test(m))).toBe(true);
    // Absent: nothing about the report reached the teacher, and no email anywhere names the
    // reporter (the teacher's, the HOD's, the Principal's or the office's).
    expect(mail.some((m) => /report|did not take place/i.test(m))).toBe(false);
    for (const to of [teacher.email, hod.email, principal.email, absent.email, A.adminEmail]) {
      expect(named(await mailFor(to))).toEqual([]);
    }
  });
});
