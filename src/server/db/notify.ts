import "server-only";

import { formatDate, isoDate } from "@/lib/dates";
import { APPOINTMENT_REASON_LABELS } from "@/lib/validation";
import { audit } from "@/server/audit";
import { sendEmail } from "@/server/email";

import { prisma } from "./client";
import { audienceMembers } from "./notice";

// Email notifications for the parent portal (mvp-plan week 9): notices, appointments and messages.
// One dispatcher reads small outbox fields on the rows themselves (Notice.emailedAt,
// Appointment.notifiedStatus, Message.notifiedAt), so it is idempotent and can run any time:
//  - straight after a write, from the action (next/server after()), for that school;
//  - on a schedule (`pnpm notify:dispatch`), which also delivers messages held outside office
//    hours once they open.
// Each item is claimed (a conditional update) before its email is sent, so two dispatchers never
// send it twice; a failed send is logged, not retried. Emails never carry message text or notes:
// they say who and what, and link to the app. Learners' synthetic addresses are never sent to
// (sendEmail, G-09). Each claim writes one system audit row with counts only.

const appUrl = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const SYSTEM = "notifications";
const STATUSES = ["requested", "confirmed", "declined", "cancelled"] as const;

type Counts = { notices: number; appointments: number; messages: number; emails: number };

async function send(to: string, subject: string, text: string) {
  try {
    const result = await sendEmail({ to, subject, text });
    return result.sent ? 1 : 0;
  } catch (error) {
    console.error(`notify: email to ${to} failed`, error);
    return 0;
  }
}

// ─── Notices: once per notice, to everyone it is aimed at ──

async function dispatchNotices(schoolId: string, schoolName: string, now: Date, counts: Counts) {
  const due = await prisma.notice.findMany({
    where: { schoolId, publishedAt: { not: null }, withdrawnAt: null, emailedAt: null },
    select: { id: true, title: true, audience: true, gradeId: true, requiresAck: true },
  });
  for (const n of due) {
    const { count } = await prisma.notice.updateMany({
      where: { id: n.id, schoolId, emailedAt: null },
      data: { emailedAt: now },
    });
    if (count !== 1) continue;
    const members = await audienceMembers(schoolId, n.audience, n.gradeId);
    let sent = 0;
    for (const m of members) {
      sent += await send(
        m.user.email,
        `${schoolName}: ${n.title}`,
        `${schoolName} has published a notice: "${n.title}".${
          n.requiresAck ? "\n\nIt asks you to confirm that you have read it." : ""
        }\n\nRead it here:\n${appUrl()}/\n`,
      );
    }
    await audit(
      {
        session: { system: SYSTEM, schoolId },
        action: "notice.email",
        resource: { type: "Notice", id: n.id },
        meta: { recipients: members.length, sent },
      },
      prisma,
    );
    counts.notices++;
    counts.emails += sent;
  }
}

// ─── Appointments: whenever the status changes ─────────────

async function dispatchAppointments(schoolId: string, schoolName: string, counts: Counts) {
  const due = await prisma.appointment.findMany({
    where: {
      schoolId,
      // notifiedStatus differs from status (written out: Prisma can't compare a nullable column).
      OR: [
        { notifiedStatus: null },
        ...STATUSES.map((status) => ({ status, notifiedStatus: { not: status } })),
      ],
    },
    select: {
      id: true,
      status: true,
      notifiedStatus: true,
      reason: true,
      rescheduledFromId: true,
      cancelledByMembershipId: true,
      parentMembershipId: true,
      learner: { select: { firstName: true } },
      parent: { select: { user: { select: { name: true, email: true } } } },
      slot: {
        select: {
          date: true,
          startTime: true,
          location: true,
          staffMembershipId: true,
          staff: { select: { user: { select: { name: true, email: true } } } },
        },
      },
    },
  });
  for (const a of due) {
    const { count } = await prisma.appointment.updateMany({
      where: { id: a.id, schoolId, status: a.status, notifiedStatus: a.notifiedStatus },
      data: { notifiedStatus: a.status },
    });
    if (count !== 1) continue;
    const when = `${formatDate(isoDate(a.slot.date))} at ${a.slot.startTime}${
      a.slot.location ? ` (${a.slot.location})` : ""
    }`;
    const about = `${a.learner.firstName} (${APPOINTMENT_REASON_LABELS[a.reason].toLowerCase()})`;
    const staff = a.slot.staff.user;
    const parent = a.parent.user;
    const link = `${appUrl()}/`;
    const emails: [string, string, string][] = [];
    if (a.status === "requested") {
      emails.push([
        staff.email,
        `${schoolName}: meeting request from ${parent.name}`,
        `${parent.name} has asked to ${a.rescheduledFromId ? "move their meeting with you to" : "meet you on"} ${when} about ${about}.\n\nConfirm or decline it here:\n${link}`,
      ]);
    } else if (a.status === "confirmed") {
      emails.push([
        parent.email,
        `${schoolName}: meeting confirmed`,
        `${staff.name} has confirmed your meeting on ${when} about ${about}.\n\n${link}`,
      ]);
    } else if (a.status === "declined") {
      emails.push([
        parent.email,
        `${schoolName}: meeting request declined`,
        `${staff.name} can't meet on ${when}. You can choose another time here:\n${link}`,
      ]);
    } else if (a.status === "cancelled") {
      const byParent = a.cancelledByMembershipId === a.parentMembershipId;
      emails.push(
        byParent
          ? [
              staff.email,
              `${schoolName}: meeting cancelled`,
              `${parent.name} has cancelled the meeting on ${when}.\n\n${link}`,
            ]
          : [
              parent.email,
              `${schoolName}: meeting cancelled`,
              `${staff.name} has cancelled your meeting on ${when}. You can choose another time here:\n${link}`,
            ],
      );
    }
    let sent = 0;
    for (const [to, subject, text] of emails) sent += await send(to, subject, text);
    await audit(
      {
        session: { system: SYSTEM, schoolId },
        action: "appointment.notify",
        resource: { type: "Appointment", id: a.id },
        meta: { status: a.status, sent },
      },
      prisma,
    );
    counts.appointments++;
    counts.emails += sent;
  }
}

// ─── Messages: once delivered (office hours) ───────────────

async function dispatchMessages(schoolId: string, schoolName: string, now: Date, counts: Counts) {
  const due = await prisma.message.findMany({
    where: { schoolId, notifiedAt: null, deliverAt: { lte: now } },
    select: {
      id: true,
      authorMembershipId: true,
      conversation: {
        select: {
          parentMembershipId: true,
          learner: { select: { firstName: true } },
          parent: { select: { user: { select: { name: true, email: true } } } },
          staff: { select: { user: { select: { name: true, email: true } } } },
        },
      },
    },
  });
  for (const m of due) {
    const { count } = await prisma.message.updateMany({
      where: { id: m.id, schoolId, notifiedAt: null },
      data: { notifiedAt: now },
    });
    if (count !== 1) continue;
    const c = m.conversation;
    const fromParent = m.authorMembershipId === c.parentMembershipId;
    const [to, from] = fromParent ? [c.staff.user, c.parent.user] : [c.parent.user, c.staff.user];
    const sent = await send(
      to.email,
      `${schoolName}: new message from ${from.name}`,
      `${from.name} has sent you a message about ${c.learner.firstName}.\n\nSign in to read and reply:\n${appUrl()}/\n`,
    );
    await audit(
      {
        session: { system: SYSTEM, schoolId },
        action: "message.notify",
        resource: { type: "Message", id: m.id },
        meta: { sent },
      },
      prisma,
    );
    counts.messages++;
    counts.emails += sent;
  }
}

/** Send every due notification, for one school or every active school. Safe to run any time. */
export async function dispatchNotifications(
  options: { schoolId?: string; now?: Date } = {},
): Promise<Counts> {
  const now = options.now ?? new Date();
  const schools = await prisma.school.findMany({
    where: {
      status: "active",
      archivedAt: null,
      ...(options.schoolId ? { id: options.schoolId } : {}),
    },
    select: { id: true, name: true },
  });
  const counts: Counts = { notices: 0, appointments: 0, messages: 0, emails: 0 };
  for (const s of schools) {
    await dispatchNotices(s.id, s.name, now, counts);
    await dispatchAppointments(s.id, s.name, counts);
    await dispatchMessages(s.id, s.name, now, counts);
  }
  return counts;
}
