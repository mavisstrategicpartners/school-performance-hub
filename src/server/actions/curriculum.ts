"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { getSessionContext } from "@/server/auth/session";
import { TopicRuleError, archiveTopic, createTopic } from "@/server/db/curriculumTopic";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

// Topic entry, shared by /admin/curriculum (School Admin) and /hod/curriculum (HOD, own
// departments). The data layer re-checks the active school and the permission, and audits.
async function run(write: () => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    message = await write();
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVE_SCHOOL_REQUIRED")
      redirect("/select-school");
    if (error instanceof ZodError)
      return { error: error.issues[0]?.message ?? "Check the form and try again." };
    if (error instanceof ForbiddenError)
      return { error: "You can only manage topics for your own department's subjects." };
    if (error instanceof NotFoundError) return { error: "That item doesn't exist in this school." };
    if (error instanceof TopicRuleError) return { error: error.message };
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { error: "That topic already exists for this subject, grade and term." };
    }
    throw error;
  }
  refresh();
  return { message };
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

export async function createTopicAction(_: FormState, fd: FormData): Promise<FormState> {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  return run(async () => {
    const topic = await createTopic(session, {
      termId: text(fd, "termId"),
      subjectId: text(fd, "subjectId"),
      gradeId: text(fd, "gradeId"),
      week: text(fd, "week"),
      title: text(fd, "title"),
      description: text(fd, "description"),
    });
    return `Added "${topic.title}" to week ${topic.week}.`;
  });
}

export async function archiveTopicAction(_: FormState, fd: FormData): Promise<FormState> {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  return run(async () => {
    await archiveTopic(session, text(fd, "topicId"));
    return "Topic archived.";
  });
}
