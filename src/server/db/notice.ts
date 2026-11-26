import "server-only";

import type { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { noticeInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { type Actor, type NoticeAudience, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { assertInSchool } from "./links";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class NoticeRuleError extends Error {}

// School notices (mvp-plan week 9, role matrix v1.0 "Parent access"):
//   publish, withdraw   Principal and Admin only (G-05)
//   read, acknowledge   anyone the notice targets (can(): notice.read)
// A notice is published straight away and never edited; to change one, withdraw it and publish
// again. Audiences: everyone, staff, parents or learners; a grade narrows parents and learners.

const STAFF_ROLES = ["teacher", "hod", "principal", "admin"] as const;
const ANY_NOTICE = { type: "notice", audience: "school", gradeId: null } as const;

async function schoolActor(session: SessionContext): Promise<Actor> {
  const actor = await loadActor(session);
  if (actor.kind === "platform") throw new ForbiddenError("read notice");
  return actor;
}

// Published, not withdrawn, and aimed at this member (the same rule as can(): notice.read).
function targetedWhere(actor: Actor): Prisma.NoticeWhereInput {
  if ((STAFF_ROLES as readonly string[]).includes(actor.role)) {
    return { audience: { in: ["school", "staff"] } };
  }
  const own: NoticeAudience = actor.role === "parent" ? "parents" : "learners";
  return {
    audience: { in: ["school", own] },
    OR: [{ gradeId: null }, { gradeId: { in: [...actor.gradeIds] } }],
  };
}

// The notices aimed at the signed-in member, newest first, with whether they have acknowledged.
export async function listMyNotices(session: SessionContext) {
  const { schoolId } = tenant(session);
  const actor = await schoolActor(session);
  const notices = await prisma.notice.findMany({
    where: { schoolId, publishedAt: { not: null }, withdrawnAt: null, ...targetedWhere(actor) },
    select: {
      id: true,
      title: true,
      body: true,
      audience: true,
      gradeId: true,
      requiresAck: true,
      publishedAt: true,
      grade: { select: { name: true } },
      createdBy: { select: { user: { select: { name: true } } } },
      acknowledgements: {
        where: { membershipId: actor.membershipId },
        select: { createdAt: true },
      },
    },
    orderBy: { publishedAt: "desc" },
  });
  return notices
    .filter((n) =>
      can(actor, "read", { type: "notice", schoolId, audience: n.audience, gradeId: n.gradeId }),
    )
    .map(({ acknowledgements, createdBy, grade, ...n }) => ({
      ...n,
      publishedAt: n.publishedAt!,
      gradeName: grade?.name ?? null,
      from: createdBy.user.name,
      acknowledgedAt: acknowledgements[0]?.createdAt ?? null,
    }));
}

export type MyNotice = Awaited<ReturnType<typeof listMyNotices>>[number];

// "I have read this", once, on a notice that asks for it and is aimed at the member.
export async function acknowledgeNotice(
  session: SessionContext,
  noticeId: string,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const notice = await prisma.notice.findFirst({
    where: { id: noticeId, schoolId, publishedAt: { not: null }, withdrawnAt: null },
    select: { id: true, audience: true, gradeId: true, requiresAck: true },
  });
  if (!notice) throw new NotFoundError("notice");
  await authorize(session, "read", { type: "notice", ...notice });
  if (!notice.requiresAck)
    throw new NoticeRuleError("This notice doesn't ask for acknowledgement.");
  const membershipId = session.membershipId!; // authorize() refused anyone without one
  return prisma.$transaction(async (tx) => {
    const existing = await tx.noticeAcknowledgement.findUnique({
      where: { schoolId_noticeId_membershipId: { schoolId, noticeId: notice.id, membershipId } },
    });
    if (existing) throw new NoticeRuleError("You have already acknowledged this notice.");
    const ack = await tx.noticeAcknowledgement.create({
      data: { schoolId, noticeId: notice.id, membershipId, createdAt: now },
    });
    await audit(
      {
        session,
        action: "noticeAcknowledgement.create",
        resource: { type: "NoticeAcknowledgement", id: ack.id },
        after: ack,
        meta: { noticeId: notice.id },
      },
      tx,
    );
    return ack;
  });
}

// ─── Publishing (Principal, Admin) ─────────────────────────

export async function publishNotice(
  session: SessionContext,
  input: z.input<typeof noticeInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = noticeInput.parse(input);
  await authorize(session, "create", {
    type: "notice",
    audience: data.audience,
    gradeId: data.gradeId ?? null,
  });
  return prisma.$transaction(async (tx) => {
    if (data.gradeId) await assertInSchool(tx, "grade", schoolId, data.gradeId);
    const notice = await tx.notice.create({
      data: {
        schoolId,
        title: data.title,
        body: data.body,
        audience: data.audience,
        gradeId: data.gradeId ?? null,
        requiresAck: data.requiresAck,
        publishedAt: now,
        createdByMembershipId: session.membershipId!,
        createdAt: now,
      },
    });
    await audit(
      {
        session,
        action: "notice.publish",
        resource: { type: "Notice", id: notice.id },
        after: notice,
      },
      tx,
    );
    return notice;
  });
}

export async function withdrawNotice(session: SessionContext, noticeId: string, now = new Date()) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", ANY_NOTICE);
  return prisma.$transaction(async (tx) => {
    const before = await tx.notice.findFirst({ where: { id: noticeId, schoolId } });
    if (!before) throw new NotFoundError("notice");
    if (before.withdrawnAt) throw new NoticeRuleError("This notice is already withdrawn.");
    const after = await tx.notice.update({ where: { id: before.id }, data: { withdrawnAt: now } });
    await audit(
      {
        session,
        action: "notice.withdraw",
        resource: { type: "Notice", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// The members a notice is aimed at (active memberships): every staff member for "school" and
// "staff"; parents linked to, and learners in, the grade (or the whole school) for the rest.
export async function audienceMembers(
  schoolId: string,
  audience: NoticeAudience,
  gradeId: string | null,
) {
  const inGrade = gradeId ? { class: { gradeId } } : {};
  const queries = [];
  if (audience === "school" || audience === "staff") {
    queries.push(
      prisma.membership.findMany({
        where: { schoolId, status: "active", role: { in: [...STAFF_ROLES] } },
        select: { id: true, user: { select: { name: true, email: true } } },
      }),
    );
  }
  if (audience === "school" || audience === "parents") {
    queries.push(
      prisma.membership.findMany({
        where: {
          schoolId,
          status: "active",
          role: "parent",
          guardianOf: { some: { learner: { archivedAt: null, ...inGrade } } },
        },
        select: { id: true, user: { select: { name: true, email: true } } },
      }),
    );
  }
  if (audience === "school" || audience === "learners") {
    queries.push(
      prisma.membership.findMany({
        where: {
          schoolId,
          status: "active",
          role: "learner",
          learnerProfile: { archivedAt: null, ...inGrade },
        },
        select: { id: true, user: { select: { name: true, email: true } } },
      }),
    );
  }
  return (await Promise.all(queries)).flat();
}

const manageSelect = {
  id: true,
  title: true,
  body: true,
  audience: true,
  gradeId: true,
  requiresAck: true,
  publishedAt: true,
  withdrawnAt: true,
  grade: { select: { name: true } },
  createdBy: { select: { user: { select: { name: true } } } },
  _count: { select: { acknowledgements: true } },
} as const;

// Every notice, newest first, with how many of its audience have acknowledged.
export async function listNoticesToManage(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", ANY_NOTICE);
  const [notices, grades] = await Promise.all([
    prisma.notice.findMany({
      where: { schoolId },
      select: manageSelect,
      orderBy: { createdAt: "desc" },
    }),
    prisma.grade.findMany({
      where: { schoolId, archivedAt: null },
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);
  const rows = await Promise.all(
    notices.map(async ({ _count, createdBy, grade, ...n }) => ({
      ...n,
      gradeName: grade?.name ?? null,
      from: createdBy.user.name,
      acknowledged: _count.acknowledgements,
      audienceSize: n.requiresAck
        ? (await audienceMembers(schoolId, n.audience, n.gradeId)).length
        : null,
    })),
  );
  return { notices: rows, grades };
}

export type ManagedNotice = Awaited<ReturnType<typeof listNoticesToManage>>["notices"][number];

// One notice for its publishers: who has acknowledged it and who hasn't yet.
export async function getNoticeToManage(session: SessionContext, noticeId: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", ANY_NOTICE);
  const notice = await prisma.notice.findFirst({
    where: { id: noticeId, schoolId },
    select: {
      ...manageSelect,
      acknowledgements: {
        select: { membershipId: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!notice) throw new NotFoundError("notice");
  const members = await audienceMembers(schoolId, notice.audience, notice.gradeId);
  const ackedAt = new Map(notice.acknowledgements.map((a) => [a.membershipId, a.createdAt]));
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return {
    ...notice,
    gradeName: notice.grade?.name ?? null,
    from: notice.createdBy.user.name,
    acknowledgedBy: members
      .filter((m) => ackedAt.has(m.id))
      .map((m) => ({ name: m.user.name, at: ackedAt.get(m.id)! }))
      .sort(byName),
    waitingFor: notice.requiresAck
      ? members
          .filter((m) => !ackedAt.has(m.id))
          .map((m) => ({ name: m.user.name }))
          .sort(byName)
      : [],
  };
}
