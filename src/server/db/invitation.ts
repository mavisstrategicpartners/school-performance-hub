import "server-only";

import type { z } from "zod";

import { ROLE_LABELS, type Role } from "@/lib/roles";
import { invitationInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";
import { sendEmail } from "@/server/email";

import { authorize } from "./actor";
import { prisma } from "./client";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";

const INVITATION_DAYS = 7;

// ─── Tenant-scoped invitation management (School Admin) ────

export class AlreadyMemberError extends Error {
  constructor() {
    super("ALREADY_MEMBER");
  }
}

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

    const superseded = await tx.invitation.findMany({
      where: { schoolId, email: data.email, status: "pending" },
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
        schoolId,
        email: data.email,
        role,
        inviterId: userId,
        expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
      },
    });
    await audit(
      {
        session,
        action: "invitation.create",
        resource: { type: "Invitation", id: invitation.id },
        after: invitation,
        meta: superseded.length
          ? { canceledInvitationIds: superseded.map((s) => s.id) }
          : undefined,
      },
      tx,
    );
    const school = await tx.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { name: true },
    });
    return { invitation, schoolName: school.name };
  });

  const link = `${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/accept-invite/${invitation.id}`;
  const email = await sendEmail({
    to: invitation.email,
    subject: `You're invited to ${schoolName} on School Performance Hub`,
    text: `${schoolName} has invited you to join as ${ROLE_LABELS[role]}.\n\nAccept within ${INVITATION_DAYS} days:\n${link}\n\nIf you weren't expecting this, ignore this email.`,
  });
  return { invitation, email };
}

export async function listInvitations(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "user" });
  return prisma.invitation.findMany({
    where: { schoolId },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, email: true, role: true, status: true, expiresAt: true, createdAt: true },
  });
}

export async function revokeInvitation(session: SessionContext, invitationId: string) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "user" });
  return prisma.$transaction(async (tx) => {
    const before = await tx.invitation.findFirst({ where: { id: invitationId, schoolId } });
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

// ─── Invitation acceptance (pre-tenant, explicit exception) ─
// The accept-invite page runs before the invitee has a session or an active school. These two
// functions are the only invitation access not scoped by session: the tenant comes from the
// invitation itself, which is looked up by its unguessable id (the emailed token).

export type InvitationForAcceptance = {
  id: string;
  email: string;
  role: string | null;
  schoolId: string;
  schoolName: string;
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
      email: true,
      role: true,
      status: true,
      expiresAt: true,
      schoolId: true,
      school: { select: { name: true } },
    },
  });
  if (!inv) return null;
  const base = {
    id: inv.id,
    email: inv.email,
    role: inv.role,
    schoolId: inv.schoolId,
    schoolName: inv.school.name,
  };
  if (inv.status !== "pending") return { ...base, usable: false, reason: inv.status };
  if (inv.expiresAt <= new Date()) return { ...base, usable: false, reason: "expired" };
  return { ...base, usable: true };
}

export class InvitationUnusableError extends Error {
  constructor(reason: string) {
    super(`INVITATION_UNUSABLE: ${reason}`);
  }
}

// Turns a pending invitation into a Membership for the given (already authenticated) user.
// One transaction: claim the invitation, create the membership, write the audit row.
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
    if (!inv.role) throw new InvitationUnusableError("invitation has no role");

    // Claim atomically so a token can only be used once.
    const claimed = await tx.invitation.updateMany({
      where: { id: inv.id, status: "pending", expiresAt: { gt: new Date() } },
      data: { status: "accepted" },
    });
    if (claimed.count !== 1) throw new InvitationUnusableError("not pending or expired");

    const existing = await tx.membership.findUnique({
      where: { schoolId_userId: { schoolId: inv.schoolId, userId: input.userId } },
    });
    if (existing) throw new InvitationUnusableError("already a member of this school");

    const membership = await tx.membership.create({
      data: { schoolId: inv.schoolId, userId: input.userId, role: inv.role },
    });

    const actor = { preTenant: true as const, userId: input.userId, schoolId: inv.schoolId };
    await audit(
      {
        session: actor,
        action: "invitation.accept",
        resource: { type: "Invitation", id: inv.id },
        before: { status: inv.status },
        after: { status: "accepted" },
      },
      tx,
    );
    await audit(
      {
        session: actor,
        action: "membership.create",
        resource: { type: "Membership", id: membership.id },
        after: membership,
        meta: { via: "invitation", invitationId: inv.id },
      },
      tx,
    );
    return { schoolId: inv.schoolId, membershipId: membership.id, role: membership.role };
  });
}
