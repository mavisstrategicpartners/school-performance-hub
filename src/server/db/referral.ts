import "server-only";

import type { z } from "zod";

import { addDays, dbDate, isoDate } from "@/lib/dates";
import { referralCloseInput, referralEntryInput, referralInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { type AnyActor, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { authorize, learnerFacts, loadActor } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { assertSchoolMember } from "./links";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class ReferralRuleError extends Error {}

// Referrals (mvp-plan week 8, role matrix v1.0 "Learner intervention"):
//   create      Teacher for their own learners, HOD for their department's, Principal anyone
//   act, close  the assigned owner, or the Principal
//   read        the owner, the HOD of a department that teaches the learner, the Principal
// An open referral past its due date is overdue: escalated to the Principal, who sees every
// overdue referral at the top of their list. Parents see outcomes from week 9.

const OWNER_ROLES = ["teacher", "hod", "principal"] as const;
const RECENT_DAYS = 30;

type Facts = NonNullable<Awaited<ReturnType<typeof learnerFacts>>>;
const resourceOf = (schoolId: string, facts: Facts, ownerMembershipId?: string) =>
  ({ type: "referral", schoolId, ...facts, ownerMembershipId }) as const;

const overdue = (r: { status: string; dueDate: Date }, today: string) =>
  r.status === "open" && isoDate(r.dueDate) < today;

// Staff who can own a referral, for the "owner" picker.
export async function listReferralOwners(session: SessionContext) {
  const { schoolId } = tenant(session);
  const members = await prisma.membership.findMany({
    where: { schoolId, status: "active", role: { in: [...OWNER_ROLES] } },
    select: { id: true, role: true, user: { select: { name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return members.map((m) => ({ membershipId: m.id, name: m.user.name, role: m.role }));
}

export async function createReferral(
  session: SessionContext,
  input: z.input<typeof referralInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = referralInput.parse(input);
  const facts = await learnerFacts(schoolId, data.learnerId);
  if (!facts) throw new NotFoundError("learner");
  const actor = await authorize(session, "create", resourceOf(schoolId, facts));
  const createdByMembershipId = session.membershipId!; // authorize() refused anyone without one
  if (data.dueDate <= (await schoolToday(schoolId, now))) {
    throw new ReferralRuleError("The due date must be after today.");
  }
  return prisma.$transaction(async (tx) => {
    await assertSchoolMember(tx, schoolId, data.ownerMembershipId, OWNER_ROLES, "Owner");
    const referral = await tx.referral.create({
      data: {
        schoolId,
        learnerId: data.learnerId,
        reason: data.reason,
        ownerMembershipId: data.ownerMembershipId,
        dueDate: dbDate(data.dueDate),
        createdByMembershipId,
      },
    });
    await audit(
      {
        session,
        action: "referral.create",
        resource: { type: "Referral", id: referral.id },
        after: referral,
      },
      tx,
    );
    // A teacher who hands a referral to someone else can't read it afterwards (matrix: owner,
    // HOD, Principal), so the caller knows whether to open it.
    const canRead = can(actor, "read", resourceOf(schoolId, facts, data.ownerMembershipId));
    return { ...referral, canRead };
  });
}

const listSelect = {
  id: true,
  learnerId: true,
  reason: true,
  status: true,
  dueDate: true,
  outcome: true,
  closedAt: true,
  ownerMembershipId: true,
  owner: { select: { user: { select: { name: true } } } },
  learner: {
    select: { firstName: true, lastName: true, classId: true, class: { select: { name: true } } },
  },
  _count: { select: { entries: true } },
} as const;

// Departments teaching each class, so can() can judge many referrals with one query.
async function classDepartments(schoolId: string) {
  const subjects = await prisma.classSubject.findMany({
    where: { schoolId, archivedAt: null },
    select: { classId: true, subject: { select: { departmentId: true } } },
  });
  const map = new Map<string, Set<string>>();
  for (const s of subjects) {
    if (!map.has(s.classId)) map.set(s.classId, new Set());
    map.get(s.classId)!.add(s.subject.departmentId);
  }
  return (classId: string) => [...(map.get(classId) ?? [])];
}

function readable(actor: AnyActor, schoolId: string, deptsOf: (classId: string) => string[]) {
  return (r: { learnerId: string; ownerMembershipId: string; learner: { classId: string } }) =>
    can(actor, "read", {
      type: "referral",
      schoolId,
      learnerId: r.learnerId,
      classIds: [r.learner.classId],
      departmentIds: deptsOf(r.learner.classId),
      ownerMembershipId: r.ownerMembershipId,
    });
}

// Open referrals the viewer may see (overdue first, then by due date), and those closed in the last
// RECENT_DAYS days. Optionally one learner's only.
export async function listReferrals(
  session: SessionContext,
  options: { learnerId?: string } = {},
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (actor.kind === "platform" || !(OWNER_ROLES as readonly string[]).includes(actor.role)) {
    throw new ForbiddenError("read referral");
  }
  const today = await schoolToday(schoolId, now);
  const [rows, deptsOf] = await Promise.all([
    prisma.referral.findMany({
      where: {
        schoolId,
        ...(options.learnerId ? { learnerId: options.learnerId } : {}),
        OR: [{ status: "open" }, { closedAt: { gte: dbDate(addDays(today, -RECENT_DAYS)) } }],
      },
      select: listSelect,
      orderBy: { dueDate: "asc" },
    }),
    classDepartments(schoolId),
  ]);
  return {
    date: today,
    referrals: rows
      .filter(readable(actor, schoolId, deptsOf))
      .map((r) => ({
        id: r.id,
        learnerId: r.learnerId,
        learnerName: `${r.learner.firstName} ${r.learner.lastName}`,
        className: r.learner.class.name,
        reason: r.reason,
        status: r.status,
        dueDate: isoDate(r.dueDate),
        overdue: overdue(r, today),
        ownerName: r.owner.user.name,
        mine: r.ownerMembershipId === actor.membershipId,
        entries: r._count.entries,
        outcome: r.outcome,
      }))
      .sort(
        (a, b) =>
          Number(b.status === "open") - Number(a.status === "open") ||
          Number(b.overdue) - Number(a.overdue) ||
          a.dueDate.localeCompare(b.dueDate),
      ),
  };
}

export type ReferralRow = Awaited<ReturnType<typeof listReferrals>>["referrals"][number];

async function loadReferral(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  const referral = await prisma.referral.findFirst({
    where: { id, schoolId },
    select: { id: true, learnerId: true, ownerMembershipId: true, status: true },
  });
  if (!referral) throw new NotFoundError("referral");
  const facts = (await learnerFacts(schoolId, referral.learnerId))!;
  return { schoolId, referral, resource: resourceOf(schoolId, facts, referral.ownerMembershipId) };
}

// One referral with its log, and what the viewer may do with it.
export async function getReferral(session: SessionContext, id: string, now = new Date()) {
  const { schoolId, resource } = await loadReferral(session, id);
  const actor = await authorize(session, "read", resource);
  const today = await schoolToday(schoolId, now);
  const r = await prisma.referral.findUniqueOrThrow({
    where: { id },
    select: {
      ...listSelect,
      createdAt: true,
      createdBy: { select: { user: { select: { name: true } } } },
      entries: {
        select: {
          id: true,
          kind: true,
          body: true,
          createdAt: true,
          author: { select: { user: { select: { name: true } } } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  const open = r.status === "open";
  return {
    id: r.id,
    learnerId: r.learnerId,
    learnerName: `${r.learner.firstName} ${r.learner.lastName}`,
    className: r.learner.class.name,
    reason: r.reason,
    status: r.status,
    dueDate: isoDate(r.dueDate),
    overdue: overdue(r, today),
    ownerName: r.owner.user.name,
    createdBy: r.createdBy.user.name,
    createdAt: r.createdAt,
    outcome: r.outcome,
    entries: r.entries.map((e) => ({
      id: e.id,
      kind: e.kind,
      body: e.body,
      createdAt: e.createdAt,
      author: e.author.user.name,
    })),
    canAct: open && can(actor, "update", resource),
    canClose: open && can(actor, "approve", resource),
  };
}

// Log an action, an evidence note or a parent contact. The owner or the Principal, while open.
export async function addReferralEntry(
  session: SessionContext,
  input: z.input<typeof referralEntryInput>,
) {
  const data = referralEntryInput.parse(input);
  const { schoolId, referral, resource } = await loadReferral(session, data.referralId);
  await authorize(session, "update", resource);
  if (referral.status !== "open") throw new ReferralRuleError("This referral is closed.");
  return prisma.$transaction(async (tx) => {
    const entry = await tx.referralEntry.create({
      data: {
        schoolId,
        referralId: referral.id,
        kind: data.kind,
        body: data.body,
        authorMembershipId: session.membershipId!,
      },
    });
    await audit(
      {
        session,
        action: "referralEntry.create",
        resource: { type: "ReferralEntry", id: entry.id },
        after: entry,
        meta: { referralId: referral.id },
      },
      tx,
    );
    return entry;
  });
}

// Close with an outcome. The owner or the Principal.
export async function closeReferral(
  session: SessionContext,
  input: z.input<typeof referralCloseInput>,
  now = new Date(),
) {
  const data = referralCloseInput.parse(input);
  const { resource } = await loadReferral(session, data.referralId);
  await authorize(session, "approve", resource);
  return prisma.$transaction(async (tx) => {
    const before = await tx.referral.findUniqueOrThrow({ where: { id: data.referralId } });
    if (before.status !== "open") throw new ReferralRuleError("This referral is already closed.");
    const after = await tx.referral.update({
      where: { id: before.id },
      data: {
        status: "closed",
        outcome: data.outcome,
        closedByMembershipId: session.membershipId!,
        closedAt: now,
      },
    });
    await audit(
      {
        session,
        action: "referral.close",
        resource: { type: "Referral", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
