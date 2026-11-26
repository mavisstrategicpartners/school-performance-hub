import "server-only";

import type { z } from "zod";

import { dbDate, isoDate } from "@/lib/dates";
import { consentInput, consentRequestInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { type Actor, can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { assertInSchool } from "./links";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

export class ConsentRuleError extends Error {}

// Digital consent (mvp-plan week 9, role matrix v1.0 "Give / withdraw consent"):
//   create, close a request   Principal and Admin (provisional: not in the matrix; like notices)
//   give, refuse, withdraw    a parent, for their linked children (can(): consent)
//   read the answers          Principal and Admin; a parent their own children's
// ConsentRecord is append-only. The latest record for a learner on a request is the current answer,
// whichever guardian gave it (MVP decision); the rest is the history. Parents can answer until the
// request is closed; the due date is a "please reply by".

const ANY_REQUEST = { type: "consentRequest", gradeId: null } as const;

type Decision = "granted" | "denied" | "withdrawn";

// Latest decision per learner from a request's records (ordered oldest first).
function currentByLearner<T extends { learnerId: string }>(records: T[]) {
  const latest = new Map<string, T>();
  for (const r of records) latest.set(r.learnerId, r);
  return latest;
}

// Learners a request is for: the whole school or one grade.
function targetLearners(schoolId: string, gradeId: string | null) {
  return prisma.learnerProfile.findMany({
    where: { schoolId, archivedAt: null, ...(gradeId ? { class: { gradeId } } : {}) },
    select: { id: true, firstName: true, lastName: true, class: { select: { name: true } } },
    orderBy: [{ class: { name: "asc" } }, { lastName: "asc" }, { firstName: "asc" }],
  });
}

// ─── Requests (Principal, Admin) ───────────────────────────

export async function publishConsentRequest(
  session: SessionContext,
  input: z.input<typeof consentRequestInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = consentRequestInput.parse(input);
  await authorize(session, "create", { type: "consentRequest", gradeId: data.gradeId ?? null });
  if (data.dueDate && data.dueDate < (await schoolToday(schoolId, now))) {
    throw new ConsentRuleError("The reply-by date can't be in the past.");
  }
  return prisma.$transaction(async (tx) => {
    if (data.gradeId) await assertInSchool(tx, "grade", schoolId, data.gradeId);
    const request = await tx.consentRequest.create({
      data: {
        schoolId,
        title: data.title,
        body: data.body,
        gradeId: data.gradeId ?? null,
        dueDate: data.dueDate ? dbDate(data.dueDate) : null,
        publishedAt: now,
        createdByMembershipId: session.membershipId!,
        createdAt: now,
      },
    });
    await audit(
      {
        session,
        action: "consentRequest.publish",
        resource: { type: "ConsentRequest", id: request.id },
        after: request,
      },
      tx,
    );
    return request;
  });
}

// Stop taking answers. The answers stay.
export async function closeConsentRequest(
  session: SessionContext,
  requestId: string,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", ANY_REQUEST);
  return prisma.$transaction(async (tx) => {
    const before = await tx.consentRequest.findFirst({ where: { id: requestId, schoolId } });
    if (!before) throw new NotFoundError("consent request");
    if (before.closedAt) throw new ConsentRuleError("This form is already closed.");
    const after = await tx.consentRequest.update({
      where: { id: before.id },
      data: { closedAt: now },
    });
    await audit(
      {
        session,
        action: "consentRequest.close",
        resource: { type: "ConsentRequest", id: after.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

const requestSelect = {
  id: true,
  title: true,
  body: true,
  gradeId: true,
  dueDate: true,
  publishedAt: true,
  closedAt: true,
  grade: { select: { name: true } },
  createdBy: { select: { user: { select: { name: true } } } },
} as const;

type RequestRow = {
  dueDate: Date | null;
  grade: { name: string } | null;
  createdBy: { user: { name: string } };
};
const shape = <T extends RequestRow>({ dueDate, grade, createdBy, ...r }: T) => ({
  ...r,
  dueDate: dueDate ? isoDate(dueDate) : null,
  gradeName: grade?.name ?? null,
  from: createdBy.user.name,
});

// Every request, newest first, with its tally of current answers.
export async function listConsentRequestsToManage(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", ANY_REQUEST);
  await authorize(session, "update", ANY_REQUEST);
  const [requests, grades] = await Promise.all([
    prisma.consentRequest.findMany({
      where: { schoolId },
      select: {
        ...requestSelect,
        records: {
          select: { learnerId: true, decision: true },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.grade.findMany({
      where: { schoolId, archivedAt: null },
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);
  const rows = await Promise.all(
    requests.map(async ({ records, ...r }) => {
      const learners = await targetLearners(schoolId, r.gradeId);
      const current = currentByLearner(records);
      const count = (d: Decision) => [...current.values()].filter((x) => x.decision === d).length;
      return {
        ...shape(r),
        learners: learners.length,
        granted: count("granted"),
        denied: count("denied"),
        withdrawn: count("withdrawn"),
        noAnswer: learners.filter((l) => !current.has(l.id)).length,
      };
    }),
  );
  return { requests: rows, grades };
}

export type ManagedConsentRequest = Awaited<
  ReturnType<typeof listConsentRequestsToManage>
>["requests"][number];

// One request for the Principal or Admin: every learner it covers with their current answer.
export async function getConsentRequestToManage(session: SessionContext, requestId: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", ANY_REQUEST);
  const request = await prisma.consentRequest.findFirst({
    where: { id: requestId, schoolId },
    select: {
      ...requestSelect,
      records: {
        select: {
          learnerId: true,
          decision: true,
          note: true,
          createdAt: true,
          parent: { select: { user: { select: { name: true } } } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!request) throw new NotFoundError("consent request");
  const { records, ...r } = request;
  const current = currentByLearner(records);
  const learners = await targetLearners(schoolId, r.gradeId);
  return {
    ...shape(r),
    learners: learners.map((l) => {
      const answer = current.get(l.id);
      return {
        id: l.id,
        name: `${l.firstName} ${l.lastName}`,
        className: l.class.name,
        decision: answer?.decision ?? null,
        by: answer?.parent.user.name ?? null,
        at: answer?.createdAt ?? null,
        note: answer?.note ?? null,
      };
    }),
  };
}

// ─── Parents ───────────────────────────────────────────────

async function parentActor(session: SessionContext): Promise<Actor> {
  const actor = await loadActor(session);
  if (actor.kind === "platform" || actor.role !== "parent") {
    throw new ForbiddenError("read consentRequest");
  }
  return actor;
}

// Open and recent requests for the parent's linked children: one line per child the request is
// for, with the current answer (from either guardian) and its history.
export async function listMyConsentRequests(session: SessionContext) {
  const { schoolId } = tenant(session);
  const actor = await parentActor(session);
  const children = await prisma.learnerProfile.findMany({
    where: { schoolId, id: { in: [...actor.linkedLearnerIds] }, archivedAt: null },
    select: { id: true, firstName: true, lastName: true, class: { select: { gradeId: true } } },
    orderBy: { firstName: "asc" },
  });
  const requests = await prisma.consentRequest.findMany({
    where: {
      schoolId,
      publishedAt: { not: null },
      OR: [{ gradeId: null }, { gradeId: { in: [...actor.gradeIds] } }],
    },
    select: {
      ...requestSelect,
      records: {
        where: { learnerId: { in: children.map((c) => c.id) } },
        select: {
          learnerId: true,
          decision: true,
          createdAt: true,
          parent: { select: { user: { select: { name: true } } } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { publishedAt: "desc" },
  });
  return requests
    .filter((r) => can(actor, "read", { type: "consentRequest", schoolId, gradeId: r.gradeId }))
    .map(({ records, ...r }) => ({
      ...shape(r),
      open: !r.closedAt,
      children: children
        .filter((c) => r.gradeId === null || c.class.gradeId === r.gradeId)
        .map((c) => {
          const history = records
            .filter((x) => x.learnerId === c.id)
            .map((x) => ({ decision: x.decision, by: x.parent.user.name, at: x.createdAt }));
          return {
            id: c.id,
            name: `${c.firstName} ${c.lastName}`,
            current: history.at(-1)?.decision ?? null,
            history,
          };
        }),
    }));
}

export type MyConsentRequest = Awaited<ReturnType<typeof listMyConsentRequests>>[number];

// A parent's answer for one linked child. Withdrawing needs a current "granted".
export async function recordConsent(
  session: SessionContext,
  input: z.input<typeof consentInput>,
  now = new Date(),
) {
  const { schoolId } = tenant(session);
  const data = consentInput.parse(input);
  const request = await prisma.consentRequest.findFirst({
    where: { id: data.requestId, schoolId, publishedAt: { not: null } },
    select: { id: true, gradeId: true, closedAt: true },
  });
  if (!request) throw new NotFoundError("consent request");
  await authorize(session, "create", { type: "consent", learnerId: data.learnerId });
  const learner = await prisma.learnerProfile.findFirst({
    where: { id: data.learnerId, schoolId, archivedAt: null },
    select: { class: { select: { gradeId: true } } },
  });
  if (!learner) throw new NotFoundError("learner");
  if (request.gradeId && learner.class.gradeId !== request.gradeId) {
    throw new ConsentRuleError("This form isn't for this child's grade.");
  }
  if (request.closedAt) throw new ConsentRuleError("This form is closed.");
  return prisma.$transaction(async (tx) => {
    const latest = await tx.consentRecord.findFirst({
      where: { schoolId, requestId: request.id, learnerId: data.learnerId },
      orderBy: { createdAt: "desc" },
      select: { decision: true },
    });
    if (data.decision === "withdrawn" && latest?.decision !== "granted") {
      throw new ConsentRuleError("Only consent that was given can be withdrawn.");
    }
    if (latest?.decision === data.decision) {
      throw new ConsentRuleError("That is already the answer on record.");
    }
    const record = await tx.consentRecord.create({
      data: {
        schoolId,
        requestId: request.id,
        learnerId: data.learnerId,
        parentMembershipId: session.membershipId!,
        decision: data.decision,
        note: data.note,
        createdAt: now, // orders the history: the latest answer is the current one
      },
    });
    await audit(
      {
        session,
        action: `consent.${data.decision}`,
        resource: { type: "ConsentRecord", id: record.id },
        after: record,
        meta: { requestId: request.id, learnerId: data.learnerId },
      },
      tx,
    );
    return record;
  });
}
