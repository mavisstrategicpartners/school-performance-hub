"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { ROLE_LABELS } from "@/lib/roles";
import { SupportDurationError } from "@/lib/support";
import { getSessionContext } from "@/server/auth/session";
import type { SessionContext } from "@/server/auth/types";
import {
  IntegrationNameTakenError,
  archiveIntegration,
  createIntegration,
  unarchiveIntegration,
  updateIntegration,
} from "@/server/db/integration";
import {
  AlreadyMemberError,
  AlreadySystemAdminError,
  inviteStaffToSchool,
  inviteSystemAdmin,
} from "@/server/db/invitation";
import {
  archiveSchool,
  createSchoolAsSystemAdmin,
  setSchoolStatus,
} from "@/server/db/schoolRegistry";
import { SupportSessionActiveError, enterSupport, exitSupport } from "@/server/db/supportAccess";
import { revokeSystemAdmin } from "@/server/db/systemAdmin";
import { ForbiddenError, NotFoundError, SupportReadOnlyError } from "@/server/db/tenant";

// Every system action: resolve the session, call the platform data layer (which checks the
// system-admin flag, support mode and can(), and writes the platform audit row), then refresh.
async function run(write: (session: SessionContext) => Promise<string>): Promise<FormState> {
  const session = await getSessionContext();
  if (!session) redirect("/login?next=/system");
  let message: string;
  try {
    message = await write(session);
  } catch (error) {
    return toFormError(error);
  }
  refresh();
  return { message };
}

function toFormError(error: unknown): FormState {
  if (error instanceof ZodError)
    return { error: error.issues[0]?.message ?? "Check the form and try again." };
  if (error instanceof SupportReadOnlyError)
    return { error: "Support mode is read-only. Exit support mode to make changes." };
  if (error instanceof SupportSessionActiveError)
    return {
      error: "You already have an active support session. Exit it before starting another.",
    };
  if (error instanceof SupportDurationError) return { error: error.message };
  if (error instanceof ForbiddenError)
    return { error: `Not allowed: ${error.message.replace(/^FORBIDDEN:?\s*/, "")}` };
  if (error instanceof NotFoundError) return { error: "That item doesn't exist." };
  if (error instanceof AlreadyMemberError)
    return { error: "That person is already a member of this school." };
  if (error instanceof AlreadySystemAdminError)
    return { error: "That person is already a system administrator." };
  if (error instanceof IntegrationNameTakenError) return { error: error.message };
  throw error;
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

const emailNote = (email: { sent: boolean; reason?: string }, to: string) =>
  email.sent
    ? `Invitation sent to ${to}.`
    : `Invitation created for ${to}, but the email was not sent (${email.reason}).`;

// ─── Schools ───────────────────────────────────────────────

export async function createSchoolAction(_: FormState, fd: FormData): Promise<FormState> {
  let schoolId: string | null = null;
  const result = await run(async (session) => {
    const { school, firstAdmin } = await createSchoolAsSystemAdmin(session, {
      name: text(fd, "name"),
      type: text(fd, "type") as never,
      firstAdminEmail: text(fd, "firstAdminEmail"),
    });
    schoolId = school.id;
    return firstAdmin
      ? `School "${school.name}" created. ${emailNote(firstAdmin.email, firstAdmin.invitation.email)}`
      : `School "${school.name}" created.`;
  });
  if (schoolId && !result?.error) redirect(`/system/schools/${schoolId}`);
  return result;
}

export async function inviteStaffAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const { invitation, email } = await inviteStaffToSchool(session, text(fd, "schoolId"), {
      email: text(fd, "email"),
      role: text(fd, "role") as never,
    });
    const role = invitation.role ? ROLE_LABELS[invitation.role] : "staff";
    return `${emailNote(email, invitation.email)} Role: ${role}.`;
  });
}

export async function setSchoolStatusAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const status = text(fd, "status") === "suspended" ? "suspended" : "active";
    const school = await setSchoolStatus(session, text(fd, "schoolId"), status);
    return status === "suspended"
      ? `${school.name} is suspended. Its members can't sign in to it.`
      : `${school.name} is active again.`;
  });
}

export async function archiveSchoolAction(_: FormState, fd: FormData): Promise<FormState> {
  if (text(fd, "confirmName").trim() !== text(fd, "schoolName")) {
    return { error: "Type the school's name exactly to archive it." };
  }
  return run(async (session) => {
    const school = await archiveSchool(session, text(fd, "schoolId"));
    return `${school.name} is archived. Its records are kept; nobody can enter it.`;
  });
}

// ─── System admins ─────────────────────────────────────────

export async function inviteSystemAdminAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const { invitation, email } = await inviteSystemAdmin(session, { email: text(fd, "email") });
    return emailNote(email, invitation.email);
  });
}

export async function revokeSystemAdminAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const user = await revokeSystemAdmin(session, text(fd, "userId"));
    return `${user.email} is no longer a system administrator.`;
  });
}

// ─── Integrations register ─────────────────────────────────

const integrationFields = (fd: FormData) => ({
  name: text(fd, "name"),
  category: text(fd, "category"),
  status: text(fd, "status") as never,
  approvalReference: text(fd, "approvalReference"),
  ownerContact: text(fd, "ownerContact"),
  notes: text(fd, "notes"),
});

export async function createIntegrationAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const row = await createIntegration(session, integrationFields(fd));
    return `"${row.name}" added to the register.`;
  });
}

export async function updateIntegrationAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const row = await updateIntegration(session, text(fd, "id"), integrationFields(fd));
    return `"${row.name}" updated.`;
  });
}

export async function archiveIntegrationAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const row = await archiveIntegration(session, text(fd, "id"));
    return `"${row.name}" archived.`;
  });
}

export async function unarchiveIntegrationAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const row = await unarchiveIntegration(session, text(fd, "id"));
    return `"${row.name}" restored to the register.`;
  });
}

// ─── Support mode ──────────────────────────────────────────

export async function enterSupportAction(_: FormState, fd: FormData): Promise<FormState> {
  const result = await run(async (session) => {
    const row = await enterSupport(session, {
      schoolId: text(fd, "schoolId"),
      reason: text(fd, "reason"),
      durationMinutes: text(fd, "durationMinutes") as never,
      confirmed: (fd.get("confirmed") === "on") as never,
    });
    return `Support mode started for ${row.schoolName}.`;
  });
  if (!result?.error) redirect("/system/support");
  return result;
}

export async function exitSupportAction(): Promise<FormState> {
  const result = await run(async (session) => {
    const ended = await exitSupport(session);
    return ended ? "Support mode ended." : "There was no active support session.";
  });
  if (!result?.error) redirect("/system/support?ended=1");
  return result;
}
