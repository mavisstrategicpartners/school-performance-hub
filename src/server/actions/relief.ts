"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { getSessionContext } from "@/server/auth/session";
import { dispatchNotifications } from "@/server/db/notify";
import {
  ReliefRuleError,
  assignRelief,
  confirmRelief,
  declineRelief,
  setStaffStatus,
} from "@/server/db/relief";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

// Relief board actions, shared by /principal/relief, /hod/relief and /admin/relief. The data layer
// re-checks the active school and the permission, and audits. After an assignment or a decision,
// the email dispatcher runs for the school once the response has gone (src/server/db/notify.ts).
async function run(
  write: () => Promise<string>,
  notifySchoolId?: string | null,
): Promise<FormState> {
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
    if (error instanceof ReliefRuleError) return { error: error.message };
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { error: "Someone else just assigned relief here. Refresh and try again." };
    }
    throw error;
  }
  if (notifySchoolId) {
    after(() =>
      dispatchNotifications({ schoolId: notifySchoolId }).catch((error) =>
        console.error("notify failed", error),
      ),
    );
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

export async function setStaffStatusAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await setStaffStatus(s, {
      membershipId: text(fd, "membershipId"),
      status: text(fd, "status") as "present",
      note: text(fd, "note"),
    });
    return "Status saved.";
  });
}

export async function assignReliefAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await assignRelief(s, {
      slotId: text(fd, "slotId"),
      reliefMembershipId: text(fd, "reliefMembershipId"),
    });
    return "Relief assigned. The Admin confirms it next.";
  }, s.activeSchoolId);
}

export async function decideReliefAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    if (text(fd, "decision") === "decline") {
      await declineRelief(s, text(fd, "reliefId"));
      return "Relief declined. The lesson is uncovered again.";
    }
    await confirmRelief(s, text(fd, "reliefId"));
    return "Relief confirmed.";
  }, s.activeSchoolId);
}
