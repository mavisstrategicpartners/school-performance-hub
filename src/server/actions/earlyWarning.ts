"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { ATTENDANCE_STATUSES } from "@/lib/validation";
import { getSessionContext } from "@/server/auth/session";
import {
  AttendanceRuleError,
  recordMissedWork,
  resolveMissedWork,
  saveRegister,
} from "@/server/db/attendance";
import { LinkRoleError } from "@/server/db/links";
import {
  ReferralRuleError,
  addReferralEntry,
  closeReferral,
  createReferral,
} from "@/server/db/referral";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

// Week 8 actions: the register (/teacher/attendance), missed work and referrals
// (/teacher/learners/[id], /teacher/referrals/[id]). The data layer re-checks the active school
// and the permission, and audits.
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
    if (
      error instanceof AttendanceRuleError ||
      error instanceof ReferralRuleError ||
      error instanceof LinkRoleError
    ) {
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

// The register form sends one "status:<learnerId>" field per learner.
export async function saveRegisterAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    const entries = [...fd.entries()]
      .filter(([key]) => key.startsWith("status:"))
      .map(([key, value]) => ({
        learnerId: key.slice("status:".length),
        status: String(value) as (typeof ATTENDANCE_STATUSES)[number],
      }));
    const { changed } = await saveRegister(s, { classId: text(fd, "classId"), entries });
    return changed ? `Register saved (${changed} updated).` : "Register saved. Nothing changed.";
  });
}

export async function recordMissedWorkAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await recordMissedWork(s, {
      learnerId: text(fd, "learnerId"),
      classSubjectId: text(fd, "classSubjectId"),
      title: text(fd, "title"),
      dueDate: text(fd, "dueDate"),
    });
    return "Missed work logged.";
  });
}

export async function resolveMissedWorkAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await resolveMissedWork(s, text(fd, "missedWorkId"));
    return "Marked as resolved.";
  });
}

export async function createReferralAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  let id: string | undefined;
  const state = await run(async () => {
    const referral = await createReferral(s, {
      learnerId: text(fd, "learnerId"),
      reason: text(fd, "reason"),
      ownerMembershipId: text(fd, "ownerMembershipId"),
      dueDate: text(fd, "dueDate"),
      source: (text(fd, "source") || "manual") as "manual",
      sourceRef: text(fd, "sourceRef"),
    });
    if (referral.canRead) id = referral.id;
    return referral.canRead ? "Referral created." : "Referral created and handed to its owner.";
  });
  if (id) redirect(`/teacher/referrals/${id}`);
  return state;
}

export async function addReferralEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await addReferralEntry(s, {
      referralId: text(fd, "referralId"),
      kind: text(fd, "kind") as "action",
      body: text(fd, "body"),
    });
    return "Added to the log.";
  });
}

export async function closeReferralAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await closeReferral(s, { referralId: text(fd, "referralId"), outcome: text(fd, "outcome") });
    return "Referral closed.";
  });
}
