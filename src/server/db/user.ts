import "server-only";

import { prisma } from "./client";

// User is a global auth table (G-07). Only identity lookups live here; no school data.
export async function findUserIdByEmail(email: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true },
  });
  return user?.id ?? null;
}

// The platform flag (G-22). Read from the database on every request, never from the auth cookie,
// so revoking it takes effect immediately.
export async function isSystemAdmin(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isSystemAdmin: true },
  });
  return user?.isSystemAdmin ?? false;
}
