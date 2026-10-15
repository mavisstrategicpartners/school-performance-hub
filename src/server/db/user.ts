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
