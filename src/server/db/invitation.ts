import "server-only";

import { audit } from "@/server/audit";

import { prisma } from "./client";
import { NotFoundError } from "./tenant";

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
