import "server-only";

import { formatDate, isoDate, localDate } from "@/lib/dates";
import { APPOINTMENT_REASON_LABELS } from "@/lib/validation";
import { audit } from "@/server/audit";
import { sendEmail } from "@/server/email";
import { isOpen } from "@/server/services/officeHours";

import { prisma } from "./client";
import { audienceMembers } from "./notice";

// Email notifications: notices, appointments and messages (week 9); relief assignments and a daily
// overdue-referral digest (week 10). One dispatcher reads small outbox fields on the rows themselves
// (Notice.emailedAt, Appointment.notifiedStatus, Message.notifiedAt, ReliefAssignment.notifiedStatus)
// or claims a NotificationDigest row, so it is idempotent and can run any time:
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

type Counts = {
  notices: number;
  appointments: number;
  messages: number;
  relief: number;
  digests: number;
  emails: number;
};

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

// ─── Relief (week 10): the relief teacher and the Admin office ──

const RELIEF_STATUSES = ["pending", "confirmed"] as const;

// Assigned (pending): the relief teacher hears it is provisional, and the Admin office is asked to
// confirm. Confirmed: the relief teacher. A declined assignment is deleted (relief.ts), so it is
// never emailed; the pending email says that confirmation will follow.
async function dispatchRelief(schoolId: string, schoolName: string, counts: Counts) {
  const due = await prisma.reliefAssignment.findMany({
    where: {
      schoolId,
      OR: [
        { notifiedStatus: null },
        ...RELIEF_STATUSES.map((status) => ({ status, notifiedStatus: { not: status } })),
      ],
    },
    select: {
      id: true,
      status: true,
      notifiedStatus: true,
      date: true,
      period: { select: { name: true, startTime: true } },
      slot: { select: { class: { select: { name: true } }, subject: { select: { name: true } } } },
      absent: { select: { user: { select: { name: true } } } },
      relief: { select: { user: { select: { name: true, email: true } } } },
    },
  });
  if (due.length === 0) return;
  const admins = await prisma.membership.findMany({
    where: { schoolId, status: "active", role: "admin" },
    select: { user: { select: { email: true } } },
  });
  for (const r of due) {
    const { count } = await prisma.reliefAssignment.updateMany({
      where: { id: r.id, schoolId, status: r.status, notifiedStatus: r.notifiedStatus },
      data: { notifiedStatus: r.status },
    });
    if (count !== 1) continue;
    const lesson = `${r.slot.subject.name} with ${r.slot.class.name}, ${r.period.name} (${r.period.startTime}) on ${formatDate(isoDate(r.date))}`;
    const link = `${appUrl()}/`;
    const emails: [string, string, string][] =
      r.status === "pending"
        ? [
            [
              r.relief.user.email,
              `${schoolName}: relief lesson assigned`,
              `You have been assigned to cover ${lesson} for ${r.absent.user.name}. The school office will confirm it; you will get another email then.\n\n${link}`,
            ],
            ...admins.map((a): [string, string, string] => [
              a.user.email,
              `${schoolName}: relief to confirm`,
              `${r.relief.user.name} has been assigned to cover ${lesson} for ${r.absent.user.name}. Please confirm or decline it on the relief board.\n\n${link}`,
            ]),
          ]
        : [
            [
              r.relief.user.email,
              `${schoolName}: relief lesson confirmed`,
              `Your relief lesson is confirmed: ${lesson}, covering for ${r.absent.user.name}.\n\n${link}`,
            ],
          ];
    let sent = 0;
    for (const [to, subject, text] of emails) sent += await send(to, subject, text);
    await audit(
      {
        session: { system: SYSTEM, schoolId },
        action: "relief.notify",
        resource: { type: "ReliefAssignment", id: r.id },
        meta: { status: r.status, sent },
      },
      prisma,
    );
    counts.relief++;
    counts.emails += sent;
  }
}

// ─── Overdue referrals (week 10): a daily digest ───────────

const DIGEST = "overdue_referrals";

// Once per school day, in office hours: each owner of an overdue referral gets how many of theirs
// are overdue, and the Principal the school-wide count. Counts only: no learner names in email.
async function dispatchOverdueDigest(
  school: {
    id: string;
    name: string;
    timezone: string;
    officeHoursStart: string;
    officeHoursEnd: string;
  },
  now: Date,
  counts: Counts,
) {
  const hours = { start: school.officeHoursStart, end: school.officeHoursEnd };
  if (!isOpen(now, school.timezone, hours)) return;
  const today = localDate(school.timezone, now);
  const todayDb = new Date(`${today}T00:00:00.000Z`);
  try {
    await prisma.notificationDigest.create({
      data: { schoolId: school.id, kind: DIGEST, date: todayDb, sentAt: now },
    });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") return;
    throw error;
  }
  const overdue = await prisma.referral.findMany({
    where: { schoolId: school.id, status: "open", dueDate: { lt: todayDb } },
    select: {
      ownerMembershipId: true,
      owner: { select: { user: { select: { email: true } } } },
    },
  });
  let sent = 0;
  if (overdue.length) {
    const byOwner = new Map<string, { email: string; n: number }>();
    for (const r of overdue) {
      const o = byOwner.get(r.ownerMembershipId) ?? { email: r.owner.user.email, n: 0 };
      o.n++;
      byOwner.set(r.ownerMembershipId, o);
    }
    const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
    for (const o of byOwner.values()) {
      sent += await send(
        o.email,
        `${school.name}: ${o.n} overdue ${plural(o.n, "referral", "referrals")}`,
        `${o.n} ${plural(o.n, "referral you own is", "referrals you own are")} past the due date. Please update or close ${plural(o.n, "it", "them")}.\n\n${appUrl()}/teacher/referrals`,
      );
    }
    const principals = await prisma.membership.findMany({
      where: { schoolId: school.id, status: "active", role: "principal" },
      select: { user: { select: { email: true } } },
    });
    for (const p of principals) {
      sent += await send(
        p.user.email,
        `${school.name}: ${overdue.length} overdue ${plural(overdue.length, "referral", "referrals")}`,
        `${overdue.length} ${plural(overdue.length, "referral is", "referrals are")} past the due date across the school, owned by ${byOwner.size} ${plural(byOwner.size, "person", "people")}. They are on your exceptions dashboard.\n\n${appUrl()}/principal`,
      );
    }
  }
  await audit(
    {
      session: { system: SYSTEM, schoolId: school.id },
      action: "referral.overdue_digest",
      resource: { type: "NotificationDigest" },
      meta: { date: today, overdue: overdue.length, sent },
    },
    prisma,
  );
  counts.digests++;
  counts.emails += sent;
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
    select: {
      id: true,
      name: true,
      timezone: true,
      officeHoursStart: true,
      officeHoursEnd: true,
    },
  });
  const counts: Counts = {
    notices: 0,
    appointments: 0,
    messages: 0,
    relief: 0,
    digests: 0,
    emails: 0,
  };
  for (const s of schools) {
    await dispatchNotices(s.id, s.name, now, counts);
    await dispatchAppointments(s.id, s.name, counts);
    await dispatchMessages(s.id, s.name, now, counts);
    await dispatchRelief(s.id, s.name, counts);
    await dispatchOverdueDigest(s, now, counts);
  }
  return counts;
}
