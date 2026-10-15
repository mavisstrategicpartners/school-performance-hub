"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { ROLE_LABELS, isRole } from "@/lib/roles";
import { getSessionContext } from "@/server/auth/session";
import type { SessionContext } from "@/server/auth/types";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import { AlreadyMemberError, createInvitation, revokeInvitation } from "@/server/db/invitation";
import { LinkRoleError } from "@/server/db/links";
import { changeMemberRole, setMemberStatus } from "@/server/db/membership";
import { createSubject } from "@/server/db/subject";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { SlotConflictError, SlotRuleError, createSlot } from "@/server/db/timetableSlot";

// Every admin action: resolve the session, call the tenant data layer (which re-checks the active
// school, the permission and writes the audit row), then refresh the page.
async function run(write: (session: SessionContext) => Promise<string>): Promise<FormState> {
  const session = await getSessionContext();
  if (!session) redirect("/login?next=/admin");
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
  if (error instanceof Error && error.message === "ACTIVE_SCHOOL_REQUIRED")
    redirect("/select-school");
  if (error instanceof ZodError)
    return { error: error.issues[0]?.message ?? "Check the form and try again." };
  if (error instanceof ForbiddenError)
    return { error: `Not allowed: ${error.message.replace(/^FORBIDDEN:?\s*/, "")}` };
  if (error instanceof NotFoundError) return { error: "That item doesn't exist in this school." };
  if (error instanceof AlreadyMemberError)
    return { error: "That person is already a member of this school." };
  if (error instanceof LinkRoleError || error instanceof SlotRuleError)
    return { error: error.message };
  if (error instanceof SlotConflictError) {
    return {
      error:
        error.who === "class"
          ? "That class already has a lesson in that period."
          : "That teacher is already teaching in that period.",
    };
  }
  if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
    return { error: "Something with that name already exists." };
  }
  throw error;
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

export async function inviteUserAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const { invitation, email } = await createInvitation(session, {
      email: text(fd, "email"),
      role: text(fd, "role"),
    });
    const label = isRole(invitation.role) ? ROLE_LABELS[invitation.role] : "the selected role";
    return email.sent
      ? `Invitation sent to ${invitation.email} as ${label}.`
      : `Invitation created for ${invitation.email}, but the email was not sent (${email.reason}).`;
  });
}

export async function revokeInvitationAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    await revokeInvitation(session, text(fd, "invitationId"));
    return "Invitation revoked.";
  });
}

export async function changeRoleAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const role = text(fd, "role");
    await changeMemberRole(session, {
      membershipId: text(fd, "membershipId"),
      role: role as never,
    });
    return `Role changed to ${isRole(role) ? ROLE_LABELS[role] : role}.`;
  });
}

export async function setStatusAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const status = text(fd, "status") === "suspended" ? "suspended" : "active";
    await setMemberStatus(session, text(fd, "membershipId"), status);
    return status === "suspended" ? "Member suspended." : "Member reactivated.";
  });
}

export async function createGradeAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const grade = await createGrade(session, {
      name: text(fd, "name"),
      sortOrder: text(fd, "sortOrder"),
    });
    return `Grade "${grade.name}" created.`;
  });
}

export async function createDepartmentAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const department = await createDepartment(session, {
      name: text(fd, "name"),
      hodMembershipId: text(fd, "hodMembershipId"),
    });
    return `Department "${department.name}" created.`;
  });
}

export async function createSubjectAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const subject = await createSubject(session, {
      name: text(fd, "name"),
      code: text(fd, "code"),
      departmentId: text(fd, "departmentId"),
    });
    return `Subject "${subject.name}" created.`;
  });
}

export async function createClassAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const created = await createClass(session, {
      name: text(fd, "name"),
      gradeId: text(fd, "gradeId"),
      academicYear: text(fd, "academicYear"),
      registerTeacherMembershipId: text(fd, "registerTeacherMembershipId"),
    });
    return `Class "${created.name}" created.`;
  });
}

export async function createTermAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const term = await createTerm(session, {
      academicYear: text(fd, "academicYear"),
      number: text(fd, "number"),
      name: text(fd, "name"),
      startDate: text(fd, "startDate"),
      endDate: text(fd, "endDate"),
    });
    return `Term "${term.name}" created.`;
  });
}

export async function createPeriodAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    const period = await createPeriod(session, {
      name: text(fd, "name"),
      sortOrder: text(fd, "sortOrder"),
      startTime: text(fd, "startTime"),
      endTime: text(fd, "endTime"),
      isTeaching: fd.get("isBreak") ? "false" : "true",
    });
    return `${period.name} added (${period.startTime}–${period.endTime}).`;
  });
}

export async function createSlotAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    await createSlot(session, {
      termId: text(fd, "termId"),
      classId: text(fd, "classId"),
      subjectId: text(fd, "subjectId"),
      teacherMembershipId: text(fd, "teacherMembershipId"),
      periodId: text(fd, "periodId"),
      day: text(fd, "day") as never,
    });
    return "Lesson added to the timetable.";
  });
}

export async function assignClassSubjectAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(async (session) => {
    await assignClassSubject(session, {
      classId: text(fd, "classId"),
      subjectId: text(fd, "subjectId"),
      teacherMembershipId: text(fd, "teacherMembershipId"),
    });
    return "Teaching assignment saved.";
  });
}
