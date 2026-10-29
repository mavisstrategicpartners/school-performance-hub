import "server-only";

import type { z } from "zod";

import { isoDate, termWeek } from "@/lib/dates";
import { curriculumTopicInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import { can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { authorize, loadActor } from "./actor";
import { prisma } from "./client";
import { assertInSchool } from "./links";
import { NotFoundError, tenant } from "./tenant";

export class TopicRuleError extends Error {}

// Subjects whose topics the signed-in member may manage: every subject for the School Admin, the
// subjects of their own departments for an HOD (can(): curriculumTopic.create), none for others.
export async function listManageableSubjects(session: SessionContext) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  const subjects = await prisma.subject.findMany({
    where: { schoolId, archivedAt: null },
    select: { id: true, name: true, departmentId: true },
    orderBy: { name: "asc" },
  });
  return subjects.filter((s) =>
    can(actor, "create", { type: "curriculumTopic", schoolId, departmentId: s.departmentId }),
  );
}

// A subject's topics in a term, by grade then week. Staff may read (G-19: the Admin reads topics
// only as setup data).
export async function listTopics(session: SessionContext, termId: string, subjectId: string) {
  const { schoolId } = tenant(session);
  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, schoolId },
    select: { departmentId: true },
  });
  if (!subject) throw new NotFoundError("subject");
  await assertInSchool(prisma, "term", schoolId, termId);
  await authorize(session, "read", {
    type: "curriculumTopic",
    departmentId: subject.departmentId,
  });
  return prisma.curriculumTopic.findMany({
    where: { schoolId, termId, subjectId, archivedAt: null },
    select: {
      id: true,
      week: true,
      title: true,
      description: true,
      grade: { select: { id: true, name: true, sortOrder: true } },
    },
    orderBy: [{ grade: { sortOrder: "asc" } }, { week: "asc" }, { sortOrder: "asc" }],
  });
}

export async function createTopic(
  session: SessionContext,
  input: z.input<typeof curriculumTopicInput>,
) {
  const { schoolId } = tenant(session);
  const data = curriculumTopicInput.parse(input);
  const subject = await prisma.subject.findFirst({
    where: { id: data.subjectId, schoolId, archivedAt: null },
    select: { departmentId: true },
  });
  if (!subject) throw new NotFoundError("subject");
  await authorize(session, "create", {
    type: "curriculumTopic",
    departmentId: subject.departmentId,
  });
  return prisma.$transaction(async (tx) => {
    await assertInSchool(tx, "grade", schoolId, data.gradeId);
    const term = await tx.term.findFirst({ where: { id: data.termId, schoolId } });
    if (!term) throw new NotFoundError("term");
    const weeks = termWeek(term.startDate, isoDate(term.endDate));
    if (data.week > weeks) throw new TopicRuleError(`${term.name} has ${weeks} weeks.`);
    // New topics go to the end of their week.
    const sortOrder = await tx.curriculumTopic.count({
      where: {
        schoolId,
        termId: data.termId,
        subjectId: data.subjectId,
        gradeId: data.gradeId,
        week: data.week,
      },
    });
    const topic = await tx.curriculumTopic.create({ data: { ...data, sortOrder, schoolId } });
    await audit(
      {
        session,
        action: "curriculumTopic.create",
        resource: { type: "CurriculumTopic", id: topic.id },
        after: topic,
      },
      tx,
    );
    return topic;
  });
}

// Archived, never deleted: lesson records that cite the topic keep it.
export async function archiveTopic(session: SessionContext, id: string) {
  const { schoolId } = tenant(session);
  const topic = await prisma.curriculumTopic.findFirst({
    where: { id, schoolId, archivedAt: null },
    select: { subject: { select: { departmentId: true } } },
  });
  if (!topic) throw new NotFoundError("topic");
  await authorize(session, "update", {
    type: "curriculumTopic",
    departmentId: topic.subject.departmentId,
  });
  return prisma.$transaction(async (tx) => {
    const before = await tx.curriculumTopic.findUniqueOrThrow({ where: { id } });
    const after = await tx.curriculumTopic.update({
      where: { id },
      data: { archivedAt: new Date() },
    });
    await audit(
      {
        session,
        action: "curriculumTopic.archive",
        resource: { type: "CurriculumTopic", id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
