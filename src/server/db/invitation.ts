import "server-only";

import type { z } from "zod";

import { ROLE_LABELS, type Role } from "@/lib/roles";
import {
  invitationInput,
  staffInvitationInput,
  systemAdminInvitationInput,
} from "@/lib/validation";
import { audit, type AuditActor } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";
import { sendEmail } from "@/server/email";

import { authorize, authorizePlatform } from "./actor";
import { prisma } from "./client";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";
import type { Db } from "./types";

const INVITATION_DAYS = 7;

// Invitations are one table with a kind (G-26): "school" invites carry schoolId + role;
// "system_admin" invites carry neither. A CHECK constraint enforces the shape in Postgres.

export class AlreadyMemberError extends Error {
  constructor() {
    super("ALREADY_MEMBER");
  }
}

export class AlreadySystemAdminError extends Error {
  constructor() {
    super("ALREADY_SYSTEM_ADMIN");
  }
}

const appUrl = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

// Shared by every invite path, inside the caller's transaction: cancels any earlier pending
// invitation of the same kind for the same email (and school), creates the new one, and writes ONE
// audit row (as `auditAs`) recording both.
async function issueInvitation(
  tx: Db,
  input: { schoolId: string | null; email: string; role: Role | null; inviterId: string },
  auditAs: AuditActor,
) {
  const kind = input.schoolId ? "school" : "system_admin";
  const superseded = await tx.invitation.findMany({
    where: { kind, schoolId: input.schoolId, email: input.email, status: "pending" },
    select: { id: true },
  });
  if (superseded.length) {
    await tx.invitation.updateMany({
      where: { id: { in: superseded.map((s) => s.id) } },
      data: { status: "canceled" },
    });
  }
  const invitation = await tx.invitation.create({
    data: {
      kind,
      schoolId: input.schoolId,
      email: input.email,
      role: input.role,
      inviterId: input.inviterId,
      expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
    },
  });
  // School admins write the school's "invitation.create"; system admins write platform rows.
  const action = !("platform" in auditAs)
    ? "invitation.create"
    : kind === "school"
      ? "invitation_create"
      : "system_admin_invite";
  await audit(
    {
      session: auditAs,
      action,
      resource: { type: "Invitation", id: invitation.id },
      after: invitation,
      meta: superseded.length ? { canceledInvitationIds: superseded.map((s) => s.id) } : undefined,
    },
    tx,
  );
  return invitation;
}

async function sendSchoolInvite(
  invitation: { id: string; email: string },
  schoolName: string,
  role: Role,
) {
  const link = `${appUrl()}/accept-invite/${invitation.id}`;
  return sendEmail({
    to: invitation.email,
    subject: `You're invited to ${schoolName} on School Performance Hub`,
    text: `${schoolName} has invited you to join as ${ROLE_LABELS[role]}.\n\nAccept within ${INVITATION_DAYS} days:\n${link}\n\nIf you weren't expecting this, ignore this email.`,
  });
}

// ─── Tenant-scoped invitation management (School Admin) ────

// One audited write: any earlier pending invitation for the same email in this school is
// cancelled in the same transaction (recorded in the row's meta). The email is sent after commit.
export async function createInvitation(
  session: SessionContext,
  input: z.input<typeof invitationInput>,
) {
  const { schoolId, userId } = tenant(session);
  await authorize(session, "create", { type: "user" });
  const data = invitationInput.parse(input);
  const role = data.role as Role;

  const { invitation, schoolName } = await prisma.$transaction(async (tx) => {
    const alreadyMember = await tx.membership.count({
      where: { schoolId, user: { email: data.email } },
    });
    if (alreadyMember) throw new AlreadyMemberError();
    const invitation = await issueInvitation(
      tx,
      { schoolId, email: data.email, role, inviterId: userId },
      session,
    );
    const school = await tx.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { name: true },
    });
    return { invitation, schoolName: school.name };
  });

  return { invitation, email: await sendSchoolInvite(invitation, schoolName, role) };
}

// School invites only: system-admin invitations never appear in a school's list.
export async function listInvitations(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "user" });
  return prisma.invitation.findMany({
    where: { schoolId, kind: "school" },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, email: true, role: true, status: true, expiresAt: true, createdAt: true },
  });
}

export async function revokeInvitation(session: SessionContext, invitationId: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "user" });
  return prisma.$transaction(async (tx) => {
    const before = await tx.invitation.findFirst({
      where: { id: invitationId, schoolId, kind: "school" },
    });
    if (!before) throw new NotFoundError("invitation");
    if (before.status !== "pending")
      throw new ForbiddenError("only pending invitations can be revoked");
    const after = await tx.invitation.update({
      where: { id: before.id },
      data: { status: "canceled" },
    });
    await audit(
      {
        session,
        action: "invitation.revoke",
        resource: { type: "Invitation", id: before.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// ─── Platform invitations (system admin) ───────────────────

// G-24: a system admin invites staff (admin, principal, hod, teacher) into ANY school. Parent and
// learner are rejected by staffInvitationInput (validation) and by can() (permission).
export async function inviteStaffToSchool(
  session: SessionContext,
  schoolId: string,
  input: z.input<typeof staffInvitationInput>,
) {
  const data = staffInvitationInput.parse(input);
  authorizePlatform(session, "create", { type: "user", schoolId, role: data.role });

  const { invitation, schoolName } = await prisma.$transaction(async (tx) => {
    const school = await tx.school.findUnique({
      where: { id: schoolId },
      select: { name: true, archivedAt: true },
    });
    if (!school) throw new NotFoundError("school");
    if (school.archivedAt) throw new ForbiddenError("this school is archived");
    const alreadyMember = await tx.membership.count({
      where: { schoolId, user: { email: data.email } },
    });
    if (alreadyMember) throw new AlreadyMemberError();
    const invitation = await issueInvitation(
      tx,
      { schoolId, email: data.email, role: data.role, inviterId: session.user.id },
      { platform: session, schoolId },
    );
    return { invitation, schoolName: school.name };
  });

  return { invitation, email: await sendSchoolInvite(invitation, schoolName, data.role) };
}

export async function inviteSystemAdmin(
  session: SessionContext,
  input: z.input<typeof systemAdminInvitationInput>,
) {
  authorizePlatform(session, "create", { type: "system_admin" });
  const data = systemAdminInvitationInput.parse(input);

  const invitation = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { email: data.email },
      select: { isSystemAdmin: true },
    });
    if (existing?.isSystemAdmin) throw new AlreadySystemAdminError();
    return issueInvitation(
      tx,
      { schoolId: null, email: data.email, role: null, inviterId: session.user.id },
      { platform: session },
    );
  });

  const link = `${appUrl()}/accept-invite/${invitation.id}`;
  const email = await sendEmail({
    to: invitation.email,
    subject: "You're invited to be a system administrator of School Performance Hub",
    text: `You have been invited to become a system administrator of School Performance Hub.\n\nSystem administrators create and support schools. Reading any school's content needs a logged, time-limited support session.\n\nAccept within ${INVITATION_DAYS} days:\n${link}\n\nIf you weren't expecting this, ignore this email.`,
  });
  return { invitation, email };
}

export async function listPendingSystemAdminInvitations(session: SessionContext) {
  authorizePlatform(session, "read", { type: "system_admin" });
  return prisma.invitation.findMany({
    where: { kind: "system_admin", status: "pending", expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, email: true, expiresAt: true, createdAt: true },
  });
}

// Pending staff invitations into one school, for the system admin's school page.
export async function listSchoolInvitationsForPlatform(session: SessionContext, schoolId: string) {
  authorizePlatform(session, "read", { type: "school", schoolId });
  return prisma.invitation.findMany({
    where: { schoolId, kind: "school", status: "pending", role: { notIn: ["parent", "learner"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, email: true, role: true, expiresAt: true },
  });
}

// ─── Invitation acceptance (pre-tenant, explicit exception) ─
// The accept-invite page runs before the invitee has a session or an active school. These two
// functions are the only invitation access not scoped by session: the tenant comes from the
// invitation itself, which is looked up by its unguessable id (the emailed token).

export type InvitationForAcceptance = {
  id: string;
  kind: "school" | "system_admin";
  email: string;
  role: string | null;
  schoolId: string | null;
  schoolName: string | null;
  usable: boolean;
  reason?: "accepted" | "expired" | "canceled" | "rejected";
};

export async function getInvitationForAcceptance(
  invitationId: string,
): Promise<InvitationForAcceptance | null> {
  const inv = await prisma.invitation.findUnique({
    where: { id: invitationId },
    select: {
      id: true,
      kind: true,
      email: true,
      role: true,
      status: true,
      expiresAt: true,
      schoolId: true,
      school: { select: { name: true, status: true, archivedAt: true } },
    },
  });
  if (!inv) return null;
  const base = {
    id: inv.id,
    kind: inv.kind,
    email: inv.email,
    role: inv.role,
    schoolId: inv.schoolId,
    schoolName: inv.school?.name ?? null,
  };
  if (inv.status !== "pending") return { ...base, usable: false, reason: inv.status };
  if (inv.expiresAt <= new Date()) return { ...base, usable: false, reason: "expired" };
  // A suspended or archived school can't be joined (shown as cancelled to the invitee).
  if (inv.school && (inv.school.status !== "active" || inv.school.archivedAt))
    return { ...base, usable: false, reason: "canceled" };
  return { ...base, usable: true };
}

export class InvitationUnusableError extends Error {
  constructor(reason: string) {
    super(`INVITATION_UNUSABLE: ${reason}`);
  }
}

// Turns a pending invitation into what it grants for the given (already authenticated) user:
// a Membership (school invite) or the system-admin flag (system_admin invite). One transaction:
// claim the invitation, grant, write the audit row.
export async function acceptInvitation(input: {
  invitationId: string;
  userId: string;
  userEmail: string;
}) {
  return prisma.$transaction(async (tx) => {
    const inv = await tx.invitation.findUnique({ where: { id: input.invitationId } });
    if (!inv) throw new NotFoundError("invitation");
    if (inv.email.toLowerCase() !== input.userEmail.toLowerCase()) {
      throw new InvitationUnusableError("email mismatch");
    }
    if (inv.kind === "school" && (!inv.role || !inv.schoolId))
      throw new InvitationUnusableError("invitation has no role");

    // Claim atomically so a token can only be used once.
    const claimed = await tx.invitation.updateMany({
      where: { id: inv.id, status: "pending", expiresAt: { gt: new Date() } },
      data: { status: "accepted" },
    });
    if (claimed.count !== 1) throw new InvitationUnusableError("not pending or expired");

    if (inv.kind === "system_admin") {
      const before = await tx.user.findUniqueOrThrow({
        where: { id: input.userId },
        select: { isSystemAdmin: true },
      });
      await tx.user.update({ where: { id: input.userId }, data: { isSystemAdmin: true } });
      await audit(
        {
          session: { platform: { system: "invitation" } },
          action: "system_admin_create",
          resource: { type: "User", id: input.userId },
          before,
          after: { isSystemAdmin: true },
          meta: {
            via: "invitation",
            invitationId: inv.id,
            invitedBy: inv.inviterId,
            actingUserId: input.userId,
          },
        },
        tx,
      );
      return { kind: "system_admin" as const, schoolId: null, membershipId: null, role: null };
    }

    const schoolId = inv.schoolId!;
    const school = await tx.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { status: true, archivedAt: true },
    });
    if (school.status !== "active" || school.archivedAt)
      throw new InvitationUnusableError("school is not open");

    const existing = await tx.membership.findUnique({
      where: { schoolId_userId: { schoolId, userId: input.userId } },
    });
    if (existing) throw new InvitationUnusableError("already a member of this school");

    const membership = await tx.membership.create({
      data: { schoolId, userId: input.userId, role: inv.role! },
    });

    // One write path, one audit row: the invitation's status change and the membership it created.
    await audit(
      {
        session: { preTenant: true, userId: input.userId, schoolId },
        action: "invitation.accept",
        resource: { type: "Invitation", id: inv.id },
        before: { status: inv.status },
        after: { status: "accepted", membership },
        meta: { membershipId: membership.id },
      },
      tx,
    );
    return {
      kind: "school" as const,
      schoolId,
      membershipId: membership.id,
      role: membership.role,
    };
  });
}
