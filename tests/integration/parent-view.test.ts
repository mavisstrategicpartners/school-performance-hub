import { beforeAll, describe, expect, it } from "vitest";

import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { linkGuardian } from "@/server/db/guardianLink";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import { getMyChildrenOverview } from "@/server/db/parentView";
import { addReferralEntry, closeReferral, createReferral, getReferral } from "@/server/db/referral";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";

import { addMember, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let teacher: Member, parentA: Member, parentC: Member, lonely: Member;
const id = {} as Record<string, string>;

// Week 10, Task 3: a parent sees their own child's referral status and outcome, and this term's
// attendance. Never staff notes, reasons, owners or sources, and never another learner.
const NOW = new Date("2027-02-08T09:00:00Z");
const LATER = new Date("2027-02-09T09:00:00Z");
const STAFF_ONLY = "STAFF-ONLY";
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;

beforeAll(async () => {
  A = await schoolWithAdmin("PV-A");
  [teacher, parentA, parentC, lonely] = await Promise.all([
    addMember(A.session, "teacher"),
    addMember(A.session, "parent"),
    addMember(A.session, "parent"),
    addMember(A.session, "parent"),
  ]);
  const s = A.session;
  const g9 = (await createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  const dept = (await createDepartment(s, { name: "Sciences" })).id;
  const maths = (await createSubject(s, { name: "Mathematics", departmentId: dept })).id;
  const c9a = (await createClass(s, { name: "9A", gradeId: g9, academicYear: 2027 })).id;
  await assignClassSubject(s, {
    classId: c9a,
    subjectId: maths,
    teacherMembershipId: mid(teacher),
  });
  await createTerm(s, {
    academicYear: 2027,
    number: 1,
    name: "Term 1",
    startDate: "2027-01-11",
    endDate: "2027-03-26",
  });
  const enrol = (n: string, first: string) =>
    createLearnerProfile(s, {
      classId: c9a,
      firstName: first,
      lastName: "Fictional",
      admissionNumber: n,
    }).then((l) => l.id);
  id.ama = await enrol("PV-1", "Ama");
  id.cebo = await enrol("PV-2", "Cebo");
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parentA) });
  await linkGuardian(s, { learnerId: id.cebo, parentMembershipId: mid(parentC) });

  // This term: Ama present 3, late 1, absent 1. Last term's marks don't count.
  const mark = (date: string, status: "present" | "late" | "absent") => ({
    schoolId: A.school.id,
    learnerId: id.ama,
    date: new Date(date),
    status,
    recordedByMembershipId: mid(teacher),
  });
  await prisma.attendanceRecord.createMany({
    data: [
      mark("2026-12-01", "absent"),
      mark("2027-02-01", "present"),
      mark("2027-02-02", "present"),
      mark("2027-02-03", "present"),
      mark("2027-02-04", "late"),
      mark("2027-02-05", "absent"),
    ],
  });

  const refer = (learnerId: string, due: string) =>
    createReferral(
      teacher.session,
      {
        learnerId,
        reason: `${STAFF_ONLY} reason: worried about home circumstances`,
        ownerMembershipId: mid(teacher),
        dueDate: due,
      },
      NOW,
    );
  id.closed = (await refer(id.ama, "2027-02-20")).id;
  await addReferralEntry(teacher.session, {
    referralId: id.closed,
    kind: "evidence",
    body: `${STAFF_ONLY} note: spoke to the social worker`,
  });
  await closeReferral(
    teacher.session,
    { referralId: id.closed, outcome: "Ama is attending every day and has caught up on homework." },
    LATER,
  );
  id.open = (await refer(id.ama, "2027-02-25")).id;
  id.ceboRef = (await refer(id.cebo, "2027-02-25")).id;
});

describe("a parent's view of their own child", () => {
  it("sees only their linked child", async () => {
    const children = await getMyChildrenOverview(parentA.session, LATER);
    expect(children.map((c) => [c.name, c.className])).toEqual([["Ama Fictional", "9A"]]);
    const theirs = await getMyChildrenOverview(parentC.session, LATER);
    expect(theirs.map((c) => c.name)).toEqual(["Cebo Fictional"]);
    expect(await getMyChildrenOverview(lonely.session, LATER)).toEqual([]);
  });

  it("this term's attendance counts", async () => {
    const [ama] = await getMyChildrenOverview(parentA.session, LATER);
    expect(ama.term).toBe("Term 1 2027");
    expect(ama.attendance).toEqual({ present: 3, late: 1, absent: 1, days: 5 });
  });

  it("each referral's status, dates and, once closed, its outcome", async () => {
    const [ama] = await getMyChildrenOverview(parentA.session, LATER);
    expect(ama.referrals).toEqual([
      { id: id.open, status: "open", openedOn: "2027-02-08", closedOn: null, outcome: null },
      {
        id: id.closed,
        status: "closed",
        openedOn: "2027-02-08",
        closedOn: "2027-02-09",
        outcome: "Ama is attending every day and has caught up on homework.",
      },
    ]);
  });

  it("no staff notes, reasons, owners or other learners, anywhere in what is loaded", async () => {
    const json = JSON.stringify(await getMyChildrenOverview(parentA.session, LATER));
    expect(json).not.toContain(STAFF_ONLY);
    expect(json).not.toContain("Fictional teacher"); // the owner's name
    expect(json).not.toContain("Cebo");
    expect(json).not.toContain(id.ceboRef);
  });

  it("the staff referral view is refused to parents, even for their own child", async () => {
    await expect(getReferral(parentA.session, id.closed, LATER)).rejects.toThrow(/FORBIDDEN/);
    await expect(getReferral(parentA.session, id.ceboRef, LATER)).rejects.toThrow(/FORBIDDEN/);
    // Staff still see it in full.
    expect((await getReferral(teacher.session, id.closed, LATER)).reason).toContain(STAFF_ONLY);
  });

  it("parents only", async () => {
    await expect(getMyChildrenOverview(teacher.session, LATER)).rejects.toThrow(/FORBIDDEN/);
    await expect(getMyChildrenOverview(A.session, LATER)).rejects.toThrow(/FORBIDDEN/);
  });
});
