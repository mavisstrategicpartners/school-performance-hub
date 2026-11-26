import "server-only";

import type { z } from "zod";

import { localDate } from "@/lib/dates";
import { newMessageInput, replyInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { type Actor, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";
import { type OfficeHours, deliverAt, zonedInstant } from "@/server/services/officeHours";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class MessageRuleError extends Error {}

// Bounded messaging (mvp-plan week 9, role matrix v1.0 "Messaging (office hours, routed to the
// right staff member)"):
//   write      a parent, to a staff member who teaches a linked child, about that child; the staff
//              member replies in their own conversations (can(): message.create)
//   read       the two people in the conversation only: not the Principal, not the Admin, not
//              support mode (G-29). Each guardian has their own conversation.
//   close      the staff member (message.update); the parent writing again reopens it
// Office hours (src/server/services/officeHours.ts): a message written outside them is held, not
// refused. Until deliverAt nobody but its author sees it, and no email goes out (src/server/notify.ts).
// Plain text, at most MESSAGE_MAX_LENGTH characters, never edited or deleted. The audit log
// records ids, length and times, never the text (POPIA).

/** A parent may start at most this many new conversations, and send this many messages, a day. */
export const MESSAGE_LIMITS = { newConversationsPerDay: 3, messagesPerDay: 10 } as const;

async function schoolHours(schoolId: string) {
  const s = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { timezone: true, officeHoursStart: true, officeHoursEnd: true },
  });
  return {
    timezone: s.timezone,
    hours: { start: s.officeHoursStart, end: s.officeHoursEnd } satisfies OfficeHours,
  };
}

/** The school's office hours and, for a message written now, when it would be delivered. */
export async function getOfficeHours(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const { timezone, hours } = await schoolHours(schoolId);
  const due = deliverAt(now, timezone, hours);
  return { ...hours, timezone, heldUntil: due.getTime() > now.getTime() ? due : null };
}

async function schoolActor(session: SessionContext): Promise<Actor> {
  const actor = await loadActor(session);
  if (actor.kind === "platform") throw new ForbiddenError("read message");
  return actor;
}

// The audit row for a message: never its text.
const auditView = (m: {
  id: string;
  conversationId: string;
  authorMembershipId: string;
  body: string;
  sentAt: Date;
  deliverAt: Date;
}) => ({
  id: m.id,
  conversationId: m.conversationId,
  authorMembershipId: m.authorMembershipId,
  length: m.body.length,
  sentAt: m.sentAt,
  deliverAt: m.deliverAt,
});

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function writeMessage(
  tx: Tx,
  session: SessionContext,
  conversationId: string,
  body: string,
  now: Date,
  office: { timezone: string; hours: OfficeHours },
) {
  const message = await tx.message.create({
    data: {
      schoolId: tenant(session).schoolId,
      conversationId,
      authorMembershipId: session.membershipId!,
      body,
      sentAt: now,
      deliverAt: deliverAt(now, office.timezone, office.hours),
    },
  });
  await audit(
    {
      session,
      action: "message.send",
      resource: { type: "Message", id: message.id },
      after: auditView(message),
      meta: { held: message.deliverAt.getTime() > now.getTime() },
    },
    tx,
  );
  return message;
}

// Daily limits for a parent, counted from midnight school time.
async function checkLimits(
  tx: Tx,
  schoolId: string,
  membershipId: string,
  starting: boolean,
  now: Date,
  timezone: string,
) {
  const since = zonedInstant(localDate(timezone, now), "00:00", timezone);
  const [sent, started] = await Promise.all([
    tx.message.count({
      where: { schoolId, authorMembershipId: membershipId, sentAt: { gte: since } },
    }),
    starting
      ? tx.conversation.count({
          where: { schoolId, parentMembershipId: membershipId, createdAt: { gte: since } },
        })
      : 0,
  ]);
  if (sent >= MESSAGE_LIMITS.messagesPerDay) {
    throw new MessageRuleError(
      `You've reached today's limit of ${MESSAGE_LIMITS.messagesPerDay} messages. For anything urgent, phone the school.`,
    );
  }
  if (starting && started >= MESSAGE_LIMITS.newConversationsPerDay) {
    throw new MessageRuleError(
      `You can start ${MESSAGE_LIMITS.newConversationsPerDay} new conversations a day. Continue an existing one, or phone the school.`,
    );
  }
}

// ─── Parents ───────────────────────────────────────────────

// For each linked child: the staff who teach them, with subjects, and any existing conversation.
export async function listMessageContacts(session: SessionContext) {
  const { schoolId } = tenant(session);
  const actor = await schoolActor(session);
  if (actor.role !== "parent") throw new ForbiddenError("create message");
  const [children, conversations] = await Promise.all([
    prisma.learnerProfile.findMany({
      where: { schoolId, id: { in: [...actor.linkedLearnerIds] }, archivedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        class: {
          select: {
            classSubjects: {
              where: { archivedAt: null, teacherMembershipId: { not: null } },
              select: {
                teacherMembershipId: true,
                subject: { select: { name: true } },
                teacher: { select: { user: { select: { name: true } } } },
              },
            },
          },
        },
      },
      orderBy: { firstName: "asc" },
    }),
    prisma.conversation.findMany({
      where: { schoolId, parentMembershipId: actor.membershipId },
      select: { id: true, learnerId: true, staffMembershipId: true },
    }),
  ]);
  return children.map((c) => {
    const staff = new Map<string, { name: string; subjects: string[] }>();
    for (const s of c.class.classSubjects) {
      const t = staff.get(s.teacherMembershipId!) ?? { name: s.teacher!.user.name, subjects: [] };
      t.subjects.push(s.subject.name);
      staff.set(s.teacherMembershipId!, t);
    }
    return {
      id: c.id,
      name: `${c.firstName} ${c.lastName}`,
      staff: [...staff.entries()]
        .map(([membershipId, t]) => ({
          membershipId,
          name: t.name,
          subjects: t.subjects.sort(),
          conversationId:
            conversations.find((x) => x.learnerId === c.id && x.staffMembershipId === membershipId)
              ?.id ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  });
}

export type MessageContactChild = Awaited<ReturnType<typeof listMessageContacts>>[number];

// A parent writes to one of their child's teachers: into the existing conversation (reopening it
// if closed) or a new one.
export async function sendNewMessage(
  session: SessionContext,
  input: z.input<typeof newMessageInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = newMessageInput.parse(input);
  const actor = await authorize(session, "create", {
    type: "message",
    learnerId: data.learnerId,
    staffMembershipId: data.staffMembershipId,
  });
  if (actor.kind === "platform" || actor.role !== "parent") {
    throw new ForbiddenError("create message"); // staff reply in their own conversations
  }
  const office = await schoolHours(schoolId);
  return prisma.$transaction(async (tx) => {
    const key = {
      schoolId,
      learnerId: data.learnerId,
      parentMembershipId: actor.membershipId,
      staffMembershipId: data.staffMembershipId,
    };
    let conversation = await tx.conversation.findUnique({
      where: { schoolId_learnerId_parentMembershipId_staffMembershipId: key },
    });
    await checkLimits(tx, schoolId, actor.membershipId, !conversation, now, office.timezone);
    if (!conversation) {
      // Its createdAt counts towards the daily limit, on the same clock as the check above.
      conversation = await tx.conversation.create({ data: { ...key, createdAt: now } });
      await audit(
        {
          session,
          action: "conversation.create",
          resource: { type: "Conversation", id: conversation.id },
          after: conversation,
        },
        tx,
      );
    } else if (conversation.status === "closed") {
      const before = conversation;
      conversation = await tx.conversation.update({
        where: { id: before.id },
        data: { status: "open", closedAt: null },
      });
      await audit(
        {
          session,
          action: "conversation.reopen",
          resource: { type: "Conversation", id: conversation.id },
          before,
          after: conversation,
        },
        tx,
      );
    }
    const message = await writeMessage(tx, session, conversation.id, data.body, now, office);
    return { conversationId: conversation.id, message };
  });
}

// ─── Both sides ────────────────────────────────────────────

// A conversation the viewer is in, with the facts can() needs. A second guardian of the same child
// is not in it: each guardian has their own.
async function loadConversation(session: SessionContext, conversationId: string) {
  const { schoolId } = tenant(session);
  const c = await prisma.conversation.findFirst({
    where: { id: conversationId, schoolId },
    select: {
      id: true,
      status: true,
      learnerId: true,
      parentMembershipId: true,
      staffMembershipId: true,
    },
  });
  if (!c) throw new NotFoundError("conversation");
  const resource = {
    type: "message",
    learnerId: c.learnerId,
    staffMembershipId: c.staffMembershipId,
  } as const;
  const actor = await authorize(session, "read", resource);
  if (actor.kind === "platform") throw new ForbiddenError("read message");
  const isParent = actor.membershipId === c.parentMembershipId;
  const isStaff = actor.membershipId === c.staffMembershipId;
  if (!isParent && !isStaff) throw new ForbiddenError("read message");
  return { schoolId, conversation: c, actor, isParent, resource };
}

export async function replyToConversation(
  session: SessionContext,
  input: z.input<typeof replyInput>,
  now = new Date(),
) {
  const data = replyInput.parse(input);
  const { schoolId, conversation, isParent, resource } = await loadConversation(
    session,
    data.conversationId,
  );
  await authorize(session, "create", resource);
  if (!isParent && conversation.status === "closed") {
    throw new MessageRuleError("This conversation is closed.");
  }
  const office = await schoolHours(schoolId);
  return prisma.$transaction(async (tx) => {
    if (isParent) {
      await checkLimits(tx, schoolId, session.membershipId!, false, now, office.timezone);
      if (conversation.status === "closed") {
        const before = await tx.conversation.findUniqueOrThrow({ where: { id: conversation.id } });
        const after = await tx.conversation.update({
          where: { id: conversation.id },
          data: { status: "open", closedAt: null },
        });
        await audit(
          {
            session,
            action: "conversation.reopen",
            resource: { type: "Conversation", id: after.id },
            before,
            after,
          },
          tx,
        );
      }
    }
    return writeMessage(tx, session, conversation.id, data.body, now, office);
  });
}

// The staff member marks a conversation as dealt with.
export async function closeConversation(
  session: SessionContext,
  conversationId: string,
  now = new Date(),
) {
  const { conversation, resource } = await loadConversation(session, conversationId);
  await authorize(session, "update", resource);
  if (conversation.status === "closed") {
    throw new MessageRuleError("This conversation is already closed.");
  }
  return prisma.$transaction(async (tx) => {
    const before = await tx.conversation.findUniqueOrThrow({ where: { id: conversation.id } });
    const after = await tx.conversation.update({
      where: { id: conversation.id },
      data: { status: "closed", closedAt: now },
    });
    await audit(
      {
        session,
        action: "conversation.close",
        resource: { type: "Conversation", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// Messages the viewer may see: delivered ones, and their own (held ones marked as such).
const visible = (membershipId: string, now: Date) => ({
  OR: [{ deliverAt: { lte: now } }, { authorMembershipId: membershipId }],
});

// The viewer's conversations, latest activity first. Staff only see a conversation once its first
// message has been delivered.
export async function listMyConversations(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const actor = await schoolActor(session);
  const asParent = actor.role === "parent";
  const rows = await prisma.conversation.findMany({
    where: {
      schoolId,
      ...(asParent
        ? { parentMembershipId: actor.membershipId }
        : {
            staffMembershipId: actor.membershipId,
            messages: { some: { deliverAt: { lte: now } } },
          }),
    },
    select: {
      id: true,
      status: true,
      learnerId: true,
      staffMembershipId: true,
      learner: { select: { firstName: true, lastName: true } },
      parent: { select: { user: { select: { name: true } } } },
      staff: { select: { user: { select: { name: true } } } },
      messages: {
        where: visible(actor.membershipId, now),
        select: { authorMembershipId: true, sentAt: true, deliverAt: true },
        orderBy: { sentAt: "desc" },
        take: 1,
      },
    },
  });
  return rows
    .filter((c) =>
      can(actor, "read", {
        type: "message",
        schoolId,
        learnerId: c.learnerId,
        staffMembershipId: c.staffMembershipId,
      }),
    )
    .map((c) => {
      const last = c.messages[0];
      return {
        id: c.id,
        status: c.status,
        learnerName: `${c.learner.firstName} ${c.learner.lastName}`,
        withName: asParent ? c.staff.user.name : c.parent.user.name,
        lastAt: last ? (last.deliverAt > now ? last.sentAt : last.deliverAt) : null,
        // The other side wrote last: it's the viewer's turn.
        awaitingYou: !!last && last.authorMembershipId !== actor.membershipId,
      };
    })
    .sort((a, b) => (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0));
}

export type MyConversation = Awaited<ReturnType<typeof listMyConversations>>[number];

export async function getConversation(
  session: SessionContext,
  conversationId: string,
  now = new Date(),
) {
  const { conversation, actor, isParent } = await loadConversation(session, conversationId);
  const c = await prisma.conversation.findUniqueOrThrow({
    where: { id: conversation.id },
    select: {
      learner: { select: { firstName: true, lastName: true, class: { select: { name: true } } } },
      parent: { select: { user: { select: { name: true } } } },
      staff: { select: { user: { select: { name: true } } } },
      messages: {
        where: visible(actor.membershipId, now),
        select: { id: true, body: true, authorMembershipId: true, sentAt: true, deliverAt: true },
        orderBy: { sentAt: "asc" },
      },
    },
  });
  return {
    id: conversation.id,
    status: conversation.status,
    isParent,
    learnerName: `${c.learner.firstName} ${c.learner.lastName}`,
    className: c.learner.class.name,
    withName: isParent ? c.staff.user.name : c.parent.user.name,
    messages: c.messages.map((m) => ({
      id: m.id,
      body: m.body,
      mine: m.authorMembershipId === actor.membershipId,
      at: m.deliverAt > now ? m.sentAt : m.deliverAt,
      heldUntil: m.deliverAt > now ? m.deliverAt : null,
    })),
  };
}
