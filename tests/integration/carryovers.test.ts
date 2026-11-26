import { beforeAll, describe, expect, it } from "vitest";

import {
  bookAppointment,
  createSlot as offerSlot,
  decideAppointment,
  listMyAppointments,
  listMyRecentMeetings,
  recordMeetingOutcome,
} from "@/server/db/appointment";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { linkGuardian } from "@/server/db/guardianLink";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import { dispatchNotifications } from "@/server/db/notify";
import { createReferral } from "@/server/db/referral";
import { assignRelief, confirmRelief, setStaffStatus } from "@/server/db/relief";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";

import { addMember, schoolWithAdmin } from "../helpers/fixtures";
import { countEmails, waitForEmail } from "../helpers/mailpit";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, hod: Member, absent: Member, relief: Member, parent: Member;
const id = {} as Record<string, string>;

// Week 10, Task 4. Monday 8 Feb 2027 in Johannesburg (UTC+2).
const NOW = new Date("2027-02-08T09:00:00Z"); // 11:00
const TUESDAY = new Date("2027-02-09T09:00:00Z");
const LAST_WEEK = new Date("2027-02-01T09:00:00Z");
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
const subjects = async (to: string) => {
  const res = await fetch(
    `http://localhost:8025/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
  );
  const body = (await res.json()) as { messages: { Subject: string }[] };
  return body.messages.map((m) => m.Subject);
};

beforeAll(async () => {
  A = await schoolWithAdmin("CO-A");
  [principal, hod, absent, relief, parent] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "parent"),
  ]);
  const s = A.session;
  const g9 = (await createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  const dept = (await createDepartment(s, { name: "Sciences", hodMembershipId: mid(hod) })).id;
  const maths = (await createSubject(s, { name: "Mathematics", departmentId: dept })).id;
  const c9a = (await createClass(s, { name: "9A", gradeId: g9, academicYear: 2027 })).id;
  await assignClassSubject(s, { classId: c9a, subjectId: maths, teacherMembershipId: mid(absent) });
  const term = await createTerm(s, {
    academicYear: 2027,
    number: 1,
    name: "Term 1",
    startDate: "2027-01-11",
    endDate: "2027-03-26",
  });
  const p1 = await createPeriod(s, {
    name: "Period 1",
    sortOrder: 1,
    startTime: "07:45",
    endTime: "08:30",
  });
  id.slot = (
    await createSlot(s, {
      termId: term.id,
      classId: c9a,
      subjectId: maths,
      teacherMembershipId: mid(absent),
      periodId: p1.id,
      day: "MONDAY",
    })
  ).id;
  id.ama = (
    await createLearnerProfile(s, {
      classId: c9a,
      firstName: "Ama",
      lastName: "Fictional",
      admissionNumber: "CO-1",
    })
  ).id;
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parent) });
});

describe("relief emails", () => {
  it("an assignment emails the relief teacher and the Admin office; confirming emails the teacher", async () => {
    await setStaffStatus(
      principal.session,
      { membershipId: mid(absent), status: "approved_leave" },
      NOW,
    );
    const assigned = await assignRelief(
      hod.session,
      { slotId: id.slot, reliefMembershipId: mid(relief) },
      NOW,
    );
    const first = await dispatchNotifications({ schoolId: A.school.id, now: NOW });
    expect(first.relief).toBe(1);
    expect((await waitForEmail(relief.email)).subject).toMatch(/relief lesson assigned/);
    const toAdmin = await waitForEmail(A.adminEmail);
    expect(toAdmin.subject).toMatch(/relief to confirm/);
    expect(toAdmin.text).toMatch(/Mathematics with 9A, Period 1/);
    // Nothing new: nothing sent again.
    expect((await dispatchNotifications({ schoolId: A.school.id, now: NOW })).relief).toBe(0);

    await confirmRelief(A.session, assigned.id, NOW);
    await dispatchNotifications({ schoolId: A.school.id, now: NOW });
    expect(await subjects(relief.email)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/relief lesson confirmed/),
        expect.stringMatching(/relief lesson assigned/),
      ]),
    );
    const notified = await prisma.auditLog.findMany({
      where: { resourceId: assigned.id, action: "relief.notify" },
      select: { meta: true },
    });
    expect(notified.map((n) => (n.meta as { status: string }).status)).toEqual([
      "pending",
      "confirmed",
    ]);
  });
});

describe("overdue referral digest", () => {
  beforeAll(async () => {
    await createReferral(
      hod.session,
      {
        learnerId: id.ama,
        reason: "Struggling with homework",
        ownerMembershipId: mid(relief),
        dueDate: "2027-02-05",
      },
      LAST_WEEK,
    );
  });

  // Wednesday and Thursday: Monday's digest was already sent when the relief test dispatched.
  const WED_EARLY = new Date("2027-02-10T04:00:00Z"); // 06:00
  const WED = new Date("2027-02-10T09:00:00Z"); // 11:00
  const THU = new Date("2027-02-11T09:00:00Z");

  it("waits for office hours, then goes out once a day to the owner and the Principal", async () => {
    expect((await dispatchNotifications({ schoolId: A.school.id, now: WED_EARLY })).digests).toBe(
      0,
    );
    const before = await countEmails(principal.email);
    expect((await dispatchNotifications({ schoolId: A.school.id, now: WED })).digests).toBe(1);
    const toPrincipal = await waitForEmail(principal.email);
    expect(toPrincipal.subject).toMatch(/1 overdue referral$/);
    expect(toPrincipal.text).not.toMatch(/Ama/); // counts only, never learner names
    expect(await subjects(relief.email)).toEqual(
      expect.arrayContaining([expect.stringMatching(/1 overdue referral$/)]),
    );
    // Once a day.
    expect((await dispatchNotifications({ schoolId: A.school.id, now: WED })).digests).toBe(0);
    expect(await countEmails(principal.email)).toBe(before + 1);
    // The next school day, again.
    expect((await dispatchNotifications({ schoolId: A.school.id, now: THU })).digests).toBe(1);
    const audit = await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, action: "referral.overdue_digest" },
      select: { meta: true },
      orderBy: { createdAt: "asc" },
    });
    const byDate = Object.fromEntries(
      audit.map((a) => {
        const m = a.meta as { date: string; overdue: number };
        return [m.date, m.overdue];
      }),
    );
    // Monday (from the relief test) had nothing overdue yet; Wednesday and Thursday had one.
    expect(byDate).toMatchObject({ "2027-02-10": 1, "2027-02-11": 1 });
  });
});

describe("meeting outcomes", () => {
  beforeAll(async () => {
    const slot = await offerSlot(
      absent.session,
      { date: "2027-02-08", startTime: "14:00", endTime: "14:15" },
      NOW,
    );
    id.appt = (
      await bookAppointment(
        parent.session,
        { slotId: slot.id, learnerId: id.ama, reason: "academic" },
        NOW,
      )
    ).id;
  });

  it("only once the confirmed meeting has started, by its staff member, once; audited", async () => {
    const outcome = {
      appointmentId: id.appt,
      attendance: "attended" as const,
      note: "Agreed a homework plan",
    };
    await expect(recordMeetingOutcome(absent.session, outcome, NOW)).rejects.toThrow(
      /Only a confirmed meeting/,
    );
    await decideAppointment(absent.session, { appointmentId: id.appt, decision: "confirmed" }, NOW);
    await expect(recordMeetingOutcome(absent.session, outcome, NOW)).rejects.toThrow(
      /once the meeting has started/,
    );
    const AFTER = new Date("2027-02-08T12:30:00Z"); // 14:30
    expect(await listMyRecentMeetings(absent.session, AFTER)).toEqual([
      expect.objectContaining({ id: id.appt, attendance: null, learnerName: "Ama Fictional" }),
    ]);
    await expect(recordMeetingOutcome(relief.session, outcome, AFTER)).rejects.toThrow(/FORBIDDEN/);
    await expect(recordMeetingOutcome(parent.session, outcome, AFTER)).rejects.toThrow(/FORBIDDEN/);
    await recordMeetingOutcome(absent.session, outcome, AFTER);
    await expect(recordMeetingOutcome(absent.session, outcome, AFTER)).rejects.toThrow(
      /already recorded/,
    );
    expect(await listMyRecentMeetings(absent.session, AFTER)).toEqual([
      expect.objectContaining({ attendance: "attended", outcomeNote: "Agreed a homework plan" }),
    ]);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { resourceId: id.appt, action: "appointment.outcome" },
    });
    expect(audit.after).toMatchObject({ attendance: "attended" });
  });

  it("the parent sees that it took place, never the staff note", async () => {
    const mine = await listMyAppointments(parent.session, TUESDAY);
    expect(mine).toEqual([expect.objectContaining({ id: id.appt, attendance: "attended" })]);
    expect(JSON.stringify(mine)).not.toContain("homework plan");
  });
});
