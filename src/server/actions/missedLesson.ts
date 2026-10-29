"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { getSessionContext } from "@/server/auth/session";
import {
  VerificationRuleError,
  decideCase,
  reportMissedLesson,
  respondToCase,
} from "@/server/db/missedLesson";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

// Missed-lesson report actions: the learner's report (/learner), the teacher's response
// (/teacher/reports) and the HOD / Principal decision (/hod/verification, /principal/verification).
// The data layer re-checks the active school and the permission, and audits.
async function run(write: () => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    message = await write();
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVE_SCHOOL_REQUIRED")
      redirect("/select-school");
    if (error instanceof ZodError)
      return { error: error.issues[0]?.message ?? "Check the form and try again." };
    if (error instanceof ForbiddenError) return { error: "You aren't allowed to do that." };
    if (error instanceof NotFoundError) return { error: "That item doesn't exist in this school." };
    if (error instanceof VerificationRuleError) return { error: error.message };
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { error: "That was already saved. Refresh the page." };
    }
    throw error;
  }
  refresh();
  return { message };
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

async function session() {
  const s = await getSessionContext();
  if (!s) redirect("/login");
  return s;
}

export async function reportMissedLessonAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await reportMissedLesson(s, { slotId: text(fd, "slotId") });
    return "Report sent. Thank you.";
  });
}

export async function respondToCaseAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await respondToCase(s, { caseId: text(fd, "caseId"), body: text(fd, "body") });
    return "Response saved.";
  });
}

export async function decideCaseAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    const decision = text(fd, "decision") as "upheld";
    await decideCase(s, {
      caseId: text(fd, "caseId"),
      decision,
      note: text(fd, "note"),
      recoveryDate: text(fd, "recoveryDate"),
    });
    return decision === "upheld"
      ? "Upheld. The lesson record now shows it did not take place."
      : "Dismissed. The lesson record is unchanged.";
  });
}
