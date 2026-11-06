import { beforeAll, describe, expect, it } from "vitest";

import {
  archiveSlot,
  bookAppointment,
  cancelAppointment,
  createSlot,
  decideAppointment,
  listBookingOptions,
  listMyAppointments,
  listMySlots,
  rescheduleAppointment,
} from "@/server/db/appointment";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { linkGuardian } from "@/server/db/guardianLink";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import {
  MESSAGE_LIMITS,
  closeConversation,
  getConversation,
  getOfficeHours,
  listMessageContacts,
  listMyConversations,
  replyToConversation,
  sendNewMessage,
} from "@/server/db/message";
import { publishNotice } from "@/server/db/notice";
import { dispatchNotifications } from "@/server/db/notify";
import { createSubject } from "@/server/db/subject";

import { addMember, schoolWithAdmin } from "../helpers/fixtures";
import { countEmails, waitForEmail } from "../helpers/mailpit";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, teacher: Member, teacher2: Member;
let parentA: Member, parentB: Member, parentC: Member;
const id = {} as Record<string, string>;

// Johannesburg is UTC+2. Monday 9 Nov 2026 10:00 (office hours), 20:00 (closed), and Tuesday 09:00.
const MONDAY = new Date("2026-11-09T08:00:00Z");
const EVENING = new Date("2026-11-09T18:00:00Z");
const TUESDAY_OPENS = new Date("2026-11-10T06:00:00Z");
const TUESDAY = new Date("2026-11-10T07:00:00Z");
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
const auditRows = (resourceIds: string[]) =>
  prisma.auditLog.findMany({
    where: { schoolId: A.school.id, resourceId: { in: resourceIds } },
    orderBy: { createdAt: "asc" },
    select: { action: true, after: true, meta: true },
  });

beforeAll(async () => {
  A = await schoolWithAdmin("AM-A");
  B = await schoolWithAdmin("AM-B");
  [principal, teacher, teacher2, parentA, parentB, parentC] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "parent"),
    addMember(A.session, "parent"),
    addMember(A.session, "parent"),
  ]);
  const s = A.session;
  const g9 = (await createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  const g10 = (await createGrade(s, { name: "Grade 10", sortOrder: 10 })).id;
  const dept = (await createDepartment(s, { name: "Sciences" })).id;
  const maths = (await createSubject(s, { name: "Mathematics", departmentId: dept })).id;
  const c9a = (await createClass(s, { name: "9A", gradeId: g9, academicYear: 2027 })).id;
  const c10a = (await createClass(s, { name: "10A", gradeId: g10, academicYear: 2027 })).id;
  await assignClassSubject(s, {
    classId: c9a,
    subjectId: maths,
    teacherMembershipId: mid(teacher),
  });
  await assignClassSubject(s, {
    classId: c10a,
    subjectId: maths,
    teacherMembershipId: mid(teacher2),
  });
  const enrol = (classId: string, n: string, first: string) =>
    createLearnerProfile(s, {
      classId,
      firstName: first,
      lastName: "Fictional",
      admissionNumber: n,
    }).then((l) => l.id);
  id.ama = await enrol(c9a, "AM-1", "Ama");
  id.cebo = await enrol(c10a, "AM-2", "Cebo");
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parentA) });
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parentB) });
  await linkGuardian(s, { learnerId: id.cebo, parentMembershipId: mid(parentC) });
});

describe("consultation slots", () => {
  it("a teacher offers their own future, non-overlapping slots; audited", async () => {
    const slot = (startTime: string, endTime: string) => ({
      date: "2026-11-11",
      startTime,
      endTime,
      location: "Room 12",
    });
    id.slot1 = (await createSlot(teacher.session, slot("14:00", "14:15"), MONDAY)).id;
    id.slot2 = (await createSlot(teacher.session, slot("14:15", "14:30"), MONDAY)).id;
    id.slot3 = (await createSlot(teacher.session, slot("14:30", "14:45"), MONDAY)).id;
    await expect(createSlot(teacher.session, slot("14:10", "14:20"), MONDAY)).rejects.toThrow(
      /overlaps/,
    );
    await expect(
      createSlot(teacher.session, { ...slot("09:00", "09:15"), date: "2026-11-09" }, MONDAY),
    ).rejects.toThrow(/hasn't started/);
    await expect(createSlot(teacher.session, slot("15:00", "14:00"), MONDAY)).rejects.toThrow(
      /end after it starts/,
    );
    await expect(createSlot(parentA.session, slot("16:00", "16:15"), MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(createSlot(A.session, slot("16:00", "16:15"), MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    expect((await auditRows([id.slot1])).map((r) => r.action)).toEqual(["consultationSlot.create"]);
  });

  it("a parent sees their child's teachers and their free slots, nobody else's", async () => {
    const [ama] = await listBookingOptions(parentA.session, MONDAY);
    expect(ama.teachers).toEqual([
      expect.objectContaining({ membershipId: mid(teacher), subjects: ["Mathematics"] }),
    ]);
    expect(ama.teachers[0].slots.map((s) => s.startTime)).toEqual(["14:00", "14:15", "14:30"]);
    const [cebo] = await listBookingOptions(parentC.session, MONDAY);
    expect(cebo.teachers.map((t) => t.membershipId)).toEqual([mid(teacher2)]);
    await expect(listBookingOptions(teacher.session, MONDAY)).rejects.toThrow(/FORBIDDEN/);
  });
});

describe("appointments", () => {
  it("a parent books a free slot with their child's teacher; one booking per slot; audited", async () => {
    const booking = { slotId: id.slot1, learnerId: id.ama, reason: "academic" as const };
    const a = await bookAppointment(parentA.session, { ...booking, note: "Maths marks" }, MONDAY);
    id.appt = a.id;
    expect(a.status).toBe("requested");
    await expect(bookAppointment(parentB.session, booking, MONDAY)).rejects.toThrow(/just booked/);
    await expect(
      bookAppointment(
        parentC.session,
        { ...booking, slotId: id.slot2, learnerId: id.cebo },
        MONDAY,
      ),
    ).rejects.toThrow(/FORBIDDEN/); // the teacher doesn't teach Cebo
    await expect(
      bookAppointment(
        parentA.session,
        { ...booking, slotId: id.slot2, learnerId: id.cebo },
        MONDAY,
      ),
    ).rejects.toThrow(/FORBIDDEN/); // not their child
    await expect(bookAppointment(B.session, booking, MONDAY)).rejects.toThrow(/NOT_FOUND/);
    expect((await auditRows([a.id])).map((r) => r.action)).toEqual(["appointment.request"]);
    const { slots } = await listMySlots(teacher.session, MONDAY);
    expect(slots[0].booking).toMatchObject({ status: "requested", learnerName: "Ama Fictional" });
  });

  it("only the teacher confirms or declines, once", async () => {
    const confirm = { appointmentId: id.appt, decision: "confirmed" as const };
    await expect(decideAppointment(parentA.session, confirm, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(decideAppointment(teacher2.session, confirm, MONDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(decideAppointment(principal.session, confirm, MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await decideAppointment(teacher.session, confirm, MONDAY);
    await expect(decideAppointment(teacher.session, confirm, MONDAY)).rejects.toThrow(
      /already been answered/,
    );
  });

  it("the booking parent reschedules to another of the teacher's slots; the old one frees up", async () => {
    await expect(
      rescheduleAppointment(parentB.session, { appointmentId: id.appt, slotId: id.slot2 }, MONDAY),
    ).rejects.toThrow(/FORBIDDEN/); // the other guardian didn't book it
    const moved = await rescheduleAppointment(
      parentA.session,
      { appointmentId: id.appt, slotId: id.slot2 },
      MONDAY,
    );
    expect(moved).toMatchObject({ status: "requested", rescheduledFromId: id.appt });
    expect(await prisma.appointment.findUniqueOrThrow({ where: { id: id.appt } })).toMatchObject({
      status: "cancelled",
      notifiedStatus: "cancelled", // the move's own email covers it
    });
    const [ama] = await listBookingOptions(parentA.session, MONDAY);
    expect(ama.teachers[0].slots.map((s) => s.startTime)).toEqual(["14:00", "14:30"]);
    id.moved = moved.id;
    // The teacher moves it again: their choice of time is confirmed straight away.
    const again = await rescheduleAppointment(
      teacher.session,
      { appointmentId: id.moved, slotId: id.slot3 },
      MONDAY,
    );
    expect(again.status).toBe("confirmed");
    id.final = again.id;
    expect((await auditRows([id.moved])).map((r) => r.action)).toEqual([
      "appointment.request",
      "appointment.reschedule",
    ]);
  });

  it("a booked slot can't be removed; cancelling frees it; the Principal reads, never acts", async () => {
    await expect(archiveSlot(teacher.session, id.slot3, MONDAY)).rejects.toThrow(/Cancel that/);
    await expect(cancelAppointment(principal.session, id.final, MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await cancelAppointment(teacher.session, id.final, MONDAY);
    await expect(cancelAppointment(parentA.session, id.final, MONDAY)).rejects.toThrow(
      /no longer active/,
    );
    await archiveSlot(teacher.session, id.slot3, MONDAY);
    const mine = await listMyAppointments(parentA.session, MONDAY);
    expect(mine.map((a) => a.status).sort()).toEqual(["cancelled", "cancelled", "cancelled"]);
  });

  it("the dispatcher emails each status change once, never the rescheduled-away booking", async () => {
    // A fresh request, so the teacher has something to hear about.
    const fresh = await bookAppointment(
      parentA.session,
      { slotId: id.slot1, learnerId: id.ama, reason: "wellbeing" },
      MONDAY,
    );
    await dispatchNotifications({ schoolId: A.school.id, now: MONDAY });
    const request = await waitForEmail(teacher.email);
    expect(request.subject).toMatch(/meeting request/);
    expect(request.text).not.toMatch(/Maths marks/); // notes never leave the app
    expect((await waitForEmail(parentA.email)).subject).toMatch(/cancelled/);
    const notified = await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, action: "appointment.notify" },
      select: { resourceId: true },
    });
    expect(notified.map((n) => n.resourceId)).not.toContain(id.appt);
    expect(notified.map((n) => n.resourceId)).toContain(fresh.id);
    const again = await dispatchNotifications({ schoolId: A.school.id, now: MONDAY });
    expect(again.appointments).toBe(0);
  });
});

describe("messages and office hours", () => {
  it("knows when office hours are open, and when a message would be held until", async () => {
    expect((await getOfficeHours(parentA.session, MONDAY)).heldUntil).toBeNull();
    expect((await getOfficeHours(parentA.session, EVENING)).heldUntil).toEqual(TUESDAY_OPENS);
  });

  it("a parent writes to their child's teacher; only those teachers", async () => {
    const [ama] = await listMessageContacts(parentA.session);
    expect(ama.staff.map((s) => s.membershipId)).toEqual([mid(teacher)]);
    const to = (learnerId: string, m: Member) => ({
      learnerId,
      staffMembershipId: mid(m),
      body: "Hello",
    });
    await expect(sendNewMessage(parentA.session, to(id.ama, teacher2), MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(sendNewMessage(parentC.session, to(id.ama, teacher), MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(sendNewMessage(teacher.session, to(id.ama, teacher), MONDAY)).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(
      sendNewMessage(parentA.session, { ...to(id.ama, teacher), body: "x".repeat(1001) }, MONDAY),
    ).rejects.toThrow(/1000 characters/);
  });

  it("outside office hours it is held: only its author sees it, until 08:00 next weekday", async () => {
    const body = "Ama was ill on Friday; could she catch up on the test?";
    const { conversationId, message } = await sendNewMessage(
      parentA.session,
      { learnerId: id.ama, staffMembershipId: mid(teacher), body },
      EVENING,
    );
    id.conv = conversationId;
    expect(message.deliverAt).toEqual(TUESDAY_OPENS);
    // The audit row has the length, never the text.
    const rows = await auditRows([message.id]);
    expect(rows.map((r) => r.action)).toEqual(["message.send"]);
    expect(rows[0].after).toMatchObject({ length: body.length });
    expect(JSON.stringify(rows)).not.toContain("ill on Friday");
    // Held: the parent sees it as held; the teacher sees nothing yet; no email goes out.
    const own = await getConversation(parentA.session, conversationId, EVENING);
    expect(own.messages).toEqual([
      expect.objectContaining({ mine: true, heldUntil: TUESDAY_OPENS }),
    ]);
    expect(await listMyConversations(teacher.session, EVENING)).toEqual([]);
    expect((await getConversation(teacher.session, conversationId, EVENING)).messages).toEqual([]);
    id.emailsBefore = String(await countEmails(teacher.email));
    expect((await dispatchNotifications({ schoolId: A.school.id, now: EVENING })).messages).toBe(0);
    expect(await countEmails(teacher.email)).toBe(Number(id.emailsBefore));
  });

  it("once office hours open it is delivered, and the teacher is emailed without the text", async () => {
    const counts = await dispatchNotifications({ schoolId: A.school.id, now: TUESDAY });
    expect(counts.messages).toBe(1);
    const [conv] = await listMyConversations(teacher.session, TUESDAY);
    expect(conv).toMatchObject({ id: id.conv, awaitingYou: true, learnerName: "Ama Fictional" });
    // The dispatcher waits for each send, so the email is already in Mailpit (newest first).
    expect(await countEmails(teacher.email)).toBe(Number(id.emailsBefore) + 1);
    const email = await waitForEmail(teacher.email);
    expect(email.subject).toMatch(/new message from/);
    expect(email.text).not.toMatch(/ill on Friday/);
    const reply = await replyToConversation(
      teacher.session,
      { conversationId: id.conv, body: "Of course. Thursday after school." },
      TUESDAY,
    );
    expect(reply.deliverAt).toEqual(TUESDAY);
    const seen = await getConversation(parentA.session, id.conv, TUESDAY);
    expect(seen.messages.map((m) => [m.mine, m.heldUntil])).toEqual([
      [true, null],
      [false, null],
    ]);
  });

  it("only the two people in it: not the other guardian, the Principal, the Admin or another school", async () => {
    await expect(getConversation(parentB.session, id.conv, TUESDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getConversation(principal.session, id.conv, TUESDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getConversation(A.session, id.conv, TUESDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getConversation(teacher2.session, id.conv, TUESDAY)).rejects.toThrow(/FORBIDDEN/);
    await expect(getConversation(B.session, id.conv, TUESDAY)).rejects.toThrow(/NOT_FOUND/);
    await expect(
      replyToConversation(parentB.session, { conversationId: id.conv, body: "Me too" }, TUESDAY),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("the teacher closes it; the parent writing again reopens it; audited", async () => {
    await expect(closeConversation(parentA.session, id.conv, TUESDAY)).rejects.toThrow(/FORBIDDEN/);
    await closeConversation(teacher.session, id.conv, TUESDAY);
    await expect(
      replyToConversation(teacher.session, { conversationId: id.conv, body: "More" }, TUESDAY),
    ).rejects.toThrow(/closed/);
    await replyToConversation(
      parentA.session,
      { conversationId: id.conv, body: "Thank you!" },
      TUESDAY,
    );
    expect((await getConversation(teacher.session, id.conv, TUESDAY)).status).toBe("open");
    expect((await auditRows([id.conv])).map((r) => r.action)).toEqual([
      "conversation.create",
      "conversation.close",
      "conversation.reopen",
    ]);
  });

  it(`a parent sends at most ${MESSAGE_LIMITS.messagesPerDay} messages a day`, async () => {
    // Tuesday so far: one reply.
    for (let i = 1; i < MESSAGE_LIMITS.messagesPerDay; i++) {
      await replyToConversation(
        parentA.session,
        { conversationId: id.conv, body: `Note ${i}` },
        TUESDAY,
      );
    }
    await expect(
      replyToConversation(parentA.session, { conversationId: id.conv, body: "One more" }, TUESDAY),
    ).rejects.toThrow(/today's limit/);
  });
});

describe("notice emails", () => {
  it("emails a new notice's audience once", async () => {
    const notice = await publishNotice(
      principal.session,
      { title: "Prize giving", body: "Prize giving is on Thursday at 18:00.", audience: "parents" },
      MONDAY,
    );
    await dispatchNotifications({ schoolId: A.school.id, now: MONDAY });
    expect((await waitForEmail(parentC.email)).subject).toMatch(/Prize giving/);
    const row = await prisma.notice.findUniqueOrThrow({ where: { id: notice.id } });
    expect(row.emailedAt).not.toBeNull();
    const [audit] = await prisma.auditLog.findMany({
      where: { resourceId: notice.id, action: "notice.email" },
      select: { meta: true },
    });
    expect(audit.meta).toMatchObject({ recipients: 3 });
    expect((await dispatchNotifications({ schoolId: A.school.id, now: MONDAY })).notices).toBe(0);
  });
});
