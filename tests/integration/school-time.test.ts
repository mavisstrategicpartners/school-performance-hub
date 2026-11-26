import { beforeAll, describe, expect, it } from "vitest";

import { bookAppointment, createSlot as offerSlot } from "@/server/db/appointment";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { getExceptions, getTrends } from "@/server/db/dashboard";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { linkGuardian } from "@/server/db/guardianLink";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import { getMyChildrenOverview } from "@/server/db/parentView";
import { closeReferral, createReferral } from "@/server/db/referral";
import { createSubject } from "@/server/db/subject";
import { createTerm, getCurrentTerm } from "@/server/db/term";

import { addMember, schoolWithAdmin } from "../helpers/fixtures";

// Week 10 hardening: dates and weeks from timestamps are the school's (Africa/Johannesburg, UTC+2),
// not UTC's. Every case below happens at 00:30 SAST, when UTC's date is still the day before.
//
// Comparisons (behaviour): which term is current; which week activity and closures count in.
// Renders computed in the data layer: a meeting's "requested on"; a referral's dates for parents.

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, teacher: Member, parent: Member;
const id = {} as Record<string, string>;

// Monday 8 Feb 2027 00:30 SAST = Sunday 7 Feb 22:30 UTC.
const MONDAY_0030 = new Date("2027-02-07T22:30:00Z");
const MONDAY_1100 = new Date("2027-02-08T09:00:00Z");
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;

beforeAll(async () => {
  A = await schoolWithAdmin("SCHOOL-TIME");
  [principal, teacher, parent] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "teacher"),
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
  id.term1 = (
    await createTerm(s, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: "2027-01-11",
      endDate: "2027-03-26",
    })
  ).id;
  id.term2 = (
    await createTerm(s, {
      academicYear: 2027,
      number: 2,
      name: "Term 2",
      startDate: "2027-04-05",
      endDate: "2027-06-25",
    })
  ).id;
  id.ama = (
    await createLearnerProfile(s, {
      classId: c9a,
      firstName: "Ama",
      lastName: "Fictional",
      admissionNumber: "ST-1",
    })
  ).id;
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parent) });
});

describe("comparisons: the school's date decides", () => {
  it("the current term: after midnight SAST on the last day of term, the next one", async () => {
    // Friday 26 Mar 23:30 SAST: still Term 1.
    const before = await getCurrentTerm(teacher.session, new Date("2027-03-26T21:30:00Z"));
    expect(before?.id).toBe(id.term1);
    // Saturday 27 Mar 00:30 SAST (UTC still says the 26th, Term 1's last day): Term 1 is over,
    // so the next to start, Term 2.
    const after = await getCurrentTerm(teacher.session, new Date("2027-03-26T22:30:00Z"));
    expect(after?.id).toBe(id.term2);
  });

  it("trend weeks: a closure and activity at 00:30 SAST Monday count in that Monday's week", async () => {
    const r = await createReferral(
      teacher.session,
      {
        learnerId: id.ama,
        reason: "Follow up",
        ownerMembershipId: mid(teacher),
        dueDate: "2027-02-05",
      },
      new Date("2027-02-01T09:00:00Z"),
    );
    await closeReferral(
      teacher.session,
      { referralId: r.id, outcome: "Settled well" },
      MONDAY_0030,
    );
    // Activity at the same moment (audit rows are database-stamped, so this one is written
    // directly with the time under test).
    await prisma.auditLog.create({
      data: {
        schoolId: A.school.id,
        actorUserId: principal.session.user.id,
        action: "probe.activity",
        resourceType: "Probe",
        createdAt: MONDAY_0030,
      },
    });
    const { weeks } = await getTrends(principal.session, MONDAY_1100);
    const week = (monday: string) => weeks.find((w) => w.week === monday)!;
    expect(week("2027-02-08")).toMatchObject({ referralsClosed: 1 });
    expect(week("2027-02-08").activeUsers).toBeGreaterThanOrEqual(1);
    expect(week("2027-02-01")).toMatchObject({ referralsClosed: 0, activeUsers: 0 });
  });
});

describe("renders from the data layer: the school's date is shown", () => {
  it("a meeting requested at 00:30 SAST Monday shows Monday", async () => {
    const slot = await offerSlot(
      teacher.session,
      { date: "2027-02-10", startTime: "14:00", endTime: "14:15" },
      MONDAY_0030,
    );
    await bookAppointment(
      parent.session,
      { slotId: slot.id, learnerId: id.ama, reason: "academic" },
      MONDAY_0030,
    );
    const { appointments } = await getExceptions(principal.session, MONDAY_1100);
    expect(appointments).toEqual([expect.objectContaining({ requestedOn: "2027-02-08" })]);
  });

  it("a referral opened and closed at 00:30 SAST shows that date to the parent", async () => {
    const r = await createReferral(
      teacher.session,
      {
        learnerId: id.ama,
        reason: "Second follow up",
        ownerMembershipId: mid(teacher),
        dueDate: "2027-02-20",
      },
      MONDAY_0030,
    );
    await closeReferral(teacher.session, { referralId: r.id, outcome: "Resolved" }, MONDAY_0030);
    const [child] = await getMyChildrenOverview(parent.session, MONDAY_1100);
    expect(child.referrals.find((x) => x.id === r.id)).toMatchObject({
      openedOn: "2027-02-08",
      closedOn: "2027-02-08",
    });
  });
});
