"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { getSessionContext } from "@/server/auth/session";
import { LessonRuleError, markLesson } from "@/server/db/lessonRecord";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

// The data layer re-checks the active school and the permission, and writes the audit row.
export async function markLessonAction(_: FormState, fd: FormData): Promise<FormState> {
  const session = await getSessionContext();
  if (!session) redirect("/login?next=/teacher/today");
  const status = text(fd, "status");
  try {
    await markLesson(
      session,
      status === "done"
        ? { slotId: text(fd, "slotId"), status, topicId: text(fd, "topicId") }
        : {
            slotId: text(fd, "slotId"),
            status: "not_done",
            reason: text(fd, "reason") as never,
            reasonNote: text(fd, "reasonNote"),
            recoveryDate: text(fd, "recoveryDate"),
          },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVE_SCHOOL_REQUIRED")
      redirect("/select-school");
    if (error instanceof ZodError)
      return { error: error.issues[0]?.message ?? "Check the form and try again." };
    if (error instanceof ForbiddenError) return { error: "You can only mark your own lessons." };
    if (error instanceof NotFoundError) return { error: "That lesson or topic doesn't exist." };
    if (error instanceof LessonRuleError) return { error: error.message };
    throw error;
  }
  refresh();
  return { message: status === "done" ? "Marked done." : "Marked not done." };
}
