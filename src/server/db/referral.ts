import "server-only";

import type { z } from "zod";

import { addDays, dbDate, formatDate, isoDate } from "@/lib/dates";
import {
  REFERRAL_SOURCES,
  referralCloseInput,
  referralEntryInput,
  referralInput,
} from "@/lib/validation";
import { audit } from "@/server/audit";
import { type AnyActor, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";
import { RISK_LABELS } from "@/server/services/risk";

import { authorize, learnerFacts, loadActor } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { assertSchoolMember } from "./links";
import { getLearnerRisk } from "./risk";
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

// Staff who can own a referral, for the "owner" picker. Only for people who start referrals
// (Teacher, HOD, Principal): it is a staff list, which parents and learners never see.
export async function listReferralOwners(session: SessionContext) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (actor.kind === "platform" || !(OWNER_ROLES as readonly string[]).includes(actor.role)) {
    throw new ForbiddenError("read referral owners");
  }
  const members = await prisma.membership.findMany({
    where: { schoolId, status: "active", role: { in: [...OWNER_ROLES] } },
    select: { id: true, role: true, user: { select: { name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return members.map((m) => ({ membershipId: m.id, name: m.user.name, role: m.role }));
}

// ─── Where a referral is started from (week 10) ────────────
// "Start a referral" links on the risk list, a verified missed-lesson report and red pacing open a
// pre-filled form; a person always chooses the learner, owner and due date and submits it. The
// system never creates a referral on its own. The source is re-checked here on submit: it must be
// in this school and visible to the person, and the learner must be in its class.

type Source = (typeof REFERRAL_SOURCES)[number];
type ResolvedSource = {
  source: Source;
  sourceRef: string | null;
  label: string | null;
  /** The class the source is about (verification, pacing): the learner must be in it. */
  classId: string | null;
  /** A suggested reason for the form. */
  reason: string;
};

async function resolveSource(
  session: SessionContext,
  actor: AnyActor,
  source: Source,
  sourceRef: string | null | undefined,
  learnerId: string | null,
  now: Date,
): Promise<ResolvedSource> {
  const { schoolId } = tenant(session);
  if (actor.kind === "platform") throw new ForbiddenError("create referral");
  if (source === "manual") {
    return { source, sourceRef: null, label: null, classId: null, reason: "" };
  }
  if (source === "risk") {
    if (!learnerId) throw new NotFoundError("learner");
    const risk = await getLearnerRisk(session, learnerId, now); // learnerRisk.read
    const label = `Learner risk list: ${RISK_LABELS[risk.risk]}${
      risk.reasons.length ? ` (${risk.reasons.join("; ")})` : ""
    }`;
    return {
      source,
      sourceRef: null,
      label,
      classId: null,
      reason: risk.reasons.length
        ? `${risk.reasons.join(". ")}. Please follow up with the learner and their family.`
        : "",
    };
  }
  if (!sourceRef) throw new NotFoundError(source === "pacing" ? "class subject" : "report");
  if (source === "verification") {
    const c = await prisma.missedLessonCase.findFirst({
      where: { id: sourceRef, schoolId },
      select: {
        status: true,
        date: true,
        teacherMembershipId: true,
        slot: {
          select: {
            classId: true,
            class: { select: { name: true } },
            subject: { select: { name: true, departmentId: true } },
          },
        },
      },
    });
    if (!c) throw new NotFoundError("report");
    const readable = can(actor, "read", {
      type: "missedLessonReport",
      schoolId,
      classId: c.slot.classId,
      departmentId: c.slot.subject.departmentId,
      teacherMembershipId: c.teacherMembershipId,
    });
    if (!readable) throw new ForbiddenError("read missedLessonReport");
    if (c.status !== "upheld") {
      throw new ReferralRuleError("Only a verified (upheld) report can start a referral.");
    }
    const lesson = `${c.slot.subject.name}, ${c.slot.class.name}, ${formatDate(isoDate(c.date))}`;
    return {
      source,
      sourceRef,
      label: `Verified missed-lesson report: ${lesson}`,
      classId: c.slot.classId,
      reason: `A ${lesson} lesson did not take place (verified). Please make sure this learner catches up on the work.`,
    };
  }
  const cs = await prisma.classSubject.findFirst({
    where: { id: sourceRef, schoolId, archivedAt: null },
    select: {
      classId: true,
      teacherMembershipId: true,
      class: { select: { name: true } },
      subject: { select: { name: true, departmentId: true } },
      teacher: { select: { user: { select: { name: true } } } },
    },
  });
  if (!cs) throw new NotFoundError("class subject");
  const readable = can(actor, "read", {
    type: "pacing",
    schoolId,
    teacherMembershipId: cs.teacherMembershipId ?? "",
    departmentId: cs.subject.departmentId,
  });
  if (!readable) throw new ForbiddenError("read pacing");
  const what = `${cs.subject.name}, ${cs.class.name}`;
  return {
    source,
    sourceRef,
    label: `Curriculum delay: ${what} (${cs.teacher?.user.name ?? "no teacher assigned"})`,
    classId: cs.classId,
    reason: `${what} is behind the curriculum plan. Please check how this learner is coping and support them to catch up.`,
  };
}

/**
 * Everything the "Start a referral" form needs, pre-filled from its source. Creates nothing: the
 * person reviews it, chooses the learner (for a class-level source), owner and due date, and submits.
 */
export async function getReferralDraft(
  session: SessionContext,
  input: { source: Source; sourceRef?: string | null; learnerId?: string | null },
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  const learnerId = input.learnerId ?? null;
  const resolved = await resolveSource(
    session,
    actor,
    input.source,
    input.sourceRef,
    learnerId,
    now,
  );
  // The learner is fixed (risk, or a link from a learner page), or chosen from the source's class.
  if (!learnerId && !resolved.classId) throw new NotFoundError("learner");
  const learners = await prisma.learnerProfile.findMany({
    where: {
      schoolId,
      archivedAt: null,
      ...(learnerId ? { id: learnerId } : { classId: resolved.classId! }),
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      classId: true,
      class: { select: { name: true } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  if (learnerId && learners.length === 0) throw new NotFoundError("learner");
  if (learners.length === 0) throw new ReferralRuleError("There are no learners in this class.");
  if (learnerId && resolved.classId && learners[0].classId !== resolved.classId) {
    throw new ReferralRuleError("That learner isn't in the class this referral is about.");
  }
  // Referral.create has one rule per class (all these learners share it): check it once.
  const facts = (await learnerFacts(schoolId, learners[0].id))!;
  if (!can(actor, "create", resourceOf(schoolId, facts))) {
    throw new ForbiddenError("create referral");
  }
  const [owners, today] = await Promise.all([
    listReferralOwners(session),
    schoolToday(schoolId, now),
  ]);
  return {
    ...resolved,
    today,
    owners,
    defaultOwner: session.membershipId!,
    learnerFixed: !!learnerId,
    learners: learners.map((l) => ({
      id: l.id,
      name: `${l.firstName} ${l.lastName}`,
      className: l.class.name,
    })),
  };
}

export type ReferralDraft = Awaited<ReturnType<typeof getReferralDraft>>;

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
  const src = await resolveSource(session, actor, data.source, data.sourceRef, data.learnerId, now);
  if (src.classId && !facts.classIds.includes(src.classId)) {
    throw new ReferralRuleError("That learner isn't in the class this referral is about.");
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
        source: src.source,
        sourceRef: src.sourceRef,
        sourceLabel: src.label,
        createdAt: now, // the same clock as the due-date check (parents see the date opened)
      },
    });
    await audit(
      {
        session,
        action: "referral.create",
        resource: { type: "Referral", id: referral.id },
        after: referral,
        ...(src.source === "manual"
          ? {}
          : { meta: { source: src.source, sourceRef: src.sourceRef } }),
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
  // This is the staff view (reason, log, owner, source). A parent's referral.read is for the
  // outcome only, which they see through getMyChildrenOverview (src/server/db/parentView.ts).
  if (actor.kind !== "platform" && actor.role === "parent") {
    throw new ForbiddenError("read referral (staff view)");
  }
  const today = await schoolToday(schoolId, now);
  const r = await prisma.referral.findUniqueOrThrow({
    where: { id },
    select: {
      ...listSelect,
      createdAt: true,
      source: true,
      sourceLabel: true,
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
    // Staff only: where it was started from (never shown to parents).
    sourceLabel: r.source === "manual" ? null : r.sourceLabel,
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
  now = new Date(),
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
        createdAt: now, // orders the log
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
