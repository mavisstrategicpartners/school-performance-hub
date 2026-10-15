import "server-only";

import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorizePlatform } from "./actor";
import { prisma } from "./client";
import { endOpenSupportSessionsInTx } from "./supportAccess";
import { NotFoundError } from "./tenant";

// System administrators (G-22, G-23): a flag on User. The first is granted only by the bootstrap
// script; more are invited by existing system admins (invitation.ts); nobody revokes themselves.

export const FIRST_SYSTEM_ADMIN_EXISTS =
  "A system administrator already exists. Use the in-app invite at /system/admins. For emergency recovery, see the README section on privileged recovery.";

export class FirstSystemAdminExistsError extends Error {
  constructor() {
    super(FIRST_SYSTEM_ADMIN_EXISTS);
  }
}

export async function systemAdminExists(): Promise<boolean> {
  return (await prisma.user.count({ where: { isSystemAdmin: true } })) > 0;
}

// Bootstrap only (scripts/system-add-admin.mts via src/server/auth/bootstrap.ts). Grants the flag
// to `userId` only if NO system admin exists yet. An advisory lock serialises concurrent runs, so
// two scripts started together can't both succeed.
export async function grantFirstSystemAdmin(userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sph:first-system-admin'))`;
    if ((await tx.user.count({ where: { isSystemAdmin: true } })) > 0) {
      throw new FirstSystemAdminExistsError();
    }
    const user = await tx.user.update({
      where: { id: userId },
      data: { isSystemAdmin: true },
      select: { id: true, email: true, isSystemAdmin: true },
    });
    await audit(
      {
        session: { platform: { system: "system:add-admin" } },
        action: "system_admin_create",
        resource: { type: "User", id: user.id },
        before: { isSystemAdmin: false },
        after: { isSystemAdmin: true },
        meta: { bootstrap: true, email: user.email },
      },
      tx,
    );
    return user;
  });
}

export async function listSystemAdmins(session: SessionContext) {
  authorizePlatform(session, "read", { type: "system_admin" });
  return prisma.user.findMany({
    where: { isSystemAdmin: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, createdAt: true },
  });
}

// Removes the flag (G-23: never your own). Any support session the target still has open is ended
// in the same transaction, so a later re-grant can't resume it.
export async function revokeSystemAdmin(session: SessionContext, targetUserId: string) {
  authorizePlatform(session, "revoke", { type: "system_admin", targetUserId });
  return prisma.$transaction(async (tx) => {
    const before = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, isSystemAdmin: true },
    });
    if (!before?.isSystemAdmin) throw new NotFoundError("system administrator");
    const after = await tx.user.update({
      where: { id: targetUserId },
      data: { isSystemAdmin: false },
      select: { id: true, email: true, isSystemAdmin: true },
    });
    const ended = await endOpenSupportSessionsInTx(tx, targetUserId, session);
    await audit(
      {
        session: { platform: session },
        action: "system_admin_revoke",
        resource: { type: "User", id: targetUserId },
        before,
        after,
        meta: ended ? { endedSupportSessions: ended } : undefined,
      },
      tx,
    );
    return after;
  });
}
