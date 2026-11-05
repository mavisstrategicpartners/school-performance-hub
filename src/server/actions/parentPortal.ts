"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { getSessionContext } from "@/server/auth/session";
import {
  ConsentRuleError,
  closeConsentRequest,
  publishConsentRequest,
  recordConsent,
} from "@/server/db/consent";
import {
  NoticeRuleError,
  acknowledgeNotice,
  publishNotice,
  withdrawNotice,
} from "@/server/db/notice";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

// Week 9 actions: notices (publish, withdraw, acknowledge) and consent (forms, answers). The data
// layer re-checks the active school and the permission, and audits.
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
    if (error instanceof NoticeRuleError || error instanceof ConsentRuleError) {
      return { error: error.message };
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

export async function publishNoticeAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await publishNotice(s, {
      title: text(fd, "title"),
      body: text(fd, "body"),
      audience: text(fd, "audience") as "school",
      gradeId: text(fd, "gradeId"),
      requiresAck: fd.get("requiresAck") === "on",
    });
    return "Notice published.";
  });
}

export async function withdrawNoticeAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await withdrawNotice(s, text(fd, "noticeId"));
    return "Notice withdrawn.";
  });
}

export async function acknowledgeNoticeAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await acknowledgeNotice(s, text(fd, "noticeId"));
    return "Thank you. Acknowledged.";
  });
}

export async function publishConsentRequestAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await publishConsentRequest(s, {
      title: text(fd, "title"),
      body: text(fd, "body"),
      gradeId: text(fd, "gradeId"),
      dueDate: text(fd, "dueDate"),
    });
    return "Consent form sent to parents.";
  });
}

export async function closeConsentRequestAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await closeConsentRequest(s, text(fd, "requestId"));
    return "Form closed. No more answers will be taken.";
  });
}

export async function recordConsentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    const decision = text(fd, "decision") as "granted";
    await recordConsent(s, {
      requestId: text(fd, "requestId"),
      learnerId: text(fd, "learnerId"),
      decision,
      note: text(fd, "note"),
    });
    return decision === "granted"
      ? "Consent given."
      : decision === "denied"
        ? "Consent refused."
        : "Consent withdrawn.";
  });
}
