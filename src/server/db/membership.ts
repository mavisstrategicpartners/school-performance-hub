import "server-only";

import type { Role } from "@/lib/roles";

import { prisma } from "./client";

// ─── Session resolution (pre-tenant) ───────────────────────
// Used only by getSessionContext() to turn a session's activeSchoolId into a role. The school id
// here comes from the Better Auth session row, not from user input.
export async function findActiveMembership(
  userId: string,
  schoolId: string,
): Promise<{ id: string; role: Role } | null> {
  return prisma.membership.findFirst({
    where: { userId, schoolId, status: "active" },
    select: { id: true, role: true },
  });
}

// The signed-in user's own schools, for the "choose a school" screen. User-scoped (explicitly
// global across schools): returns only rows belonging to this user.
export async function listMySchools(userId: string) {
  const rows = await prisma.membership.findMany({
    where: { userId, status: "active" },
    select: { schoolId: true, role: true, school: { select: { name: true } } },
    orderBy: { school: { name: "asc" } },
  });
  return rows.map((r) => ({ schoolId: r.schoolId, schoolName: r.school.name, role: r.role }));
}
