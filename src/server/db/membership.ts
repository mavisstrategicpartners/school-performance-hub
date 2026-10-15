import "server-only";

import type { z } from "zod";

import type { Role } from "@/lib/roles";
import { roleChangeInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { ForbiddenError, NotFoundError, tenant } from "./tenant";
import type { Db } from "./types";

// ─── Tenant-scoped member management (School Admin) ────────

export async function listMembers(session: SessionContext) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "user" });
  return prisma.membership.findMany({
    where: { schoolId },
    orderBy: [{ status: "asc" }, { user: { name: "asc" } }],
    select: {
      id: true,
      role: true,
      status: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true, username: true } },
    },
  });
}

async function activeAdminCount(db: Db, schoolId: string) {
  return db.membership.count({ where: { schoolId, role: "admin", status: "active" } });
}

export async function changeMemberRole(
  session: SessionContext,
  input: z.input<typeof roleChangeInput>,
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "user" });
  const data = roleChangeInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.membership.findFirst({ where: { id: data.membershipId, schoolId } });
    if (!before) throw new NotFoundError("member");
    if (before.id === session.membershipId)
      throw new ForbiddenError("you cannot change your own role");
    if (
      before.role === "admin" &&
      data.role !== "admin" &&
      (await activeAdminCount(tx, schoolId)) <= 1
    ) {
      throw new ForbiddenError("a school must keep at least one School Admin");
    }
    const after = await tx.membership.update({
      where: { id: before.id },
      data: { role: data.role },
    });
    await audit(
      {
        session,
        action: "membership.role_change",
        resource: { type: "Membership", id: before.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

export async function setMemberStatus(
  session: SessionContext,
  membershipId: string,
  status: "active" | "suspended",
) {
  const { schoolId } = tenant(session);
  await authorize(session, "update", { type: "user" });
  return prisma.$transaction(async (tx) => {
    const before = await tx.membership.findFirst({ where: { id: membershipId, schoolId } });
    if (!before) throw new NotFoundError("member");
    if (before.id === session.membershipId) throw new ForbiddenError("you cannot suspend yourself");
    if (
      status === "suspended" &&
      before.role === "admin" &&
      (await activeAdminCount(tx, schoolId)) <= 1
    ) {
      throw new ForbiddenError("a school must keep at least one School Admin");
    }
    const after = await tx.membership.update({ where: { id: before.id }, data: { status } });
    await audit(
      {
        session,
        action: status === "suspended" ? "membership.suspend" : "membership.reactivate",
        resource: { type: "Membership", id: before.id },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// ─── Session resolution (pre-tenant) ───────────────────────
// A school that is suspended or archived (system admin) can't be entered by any of its members:
// their memberships stop resolving, so every school page and data-layer call fails closed.
const OPEN_SCHOOL = { status: "active", archivedAt: null } as const;

// Used only by getSessionContext() to turn a session's activeSchoolId into a role. The school id
// here comes from the Better Auth session row, not from user input.
export async function findActiveMembership(
  userId: string,
  schoolId: string,
): Promise<{ id: string; role: Role } | null> {
  return prisma.membership.findFirst({
    where: { userId, schoolId, status: "active", school: OPEN_SCHOOL },
    select: { id: true, role: true },
  });
}

// For sign-in: how many open schools the user can enter, and how many of their schools are closed
// (suspended or archived). User-scoped; counts only, no school data.
export async function countMySchoolAccess(userId: string) {
  const [open, closed] = await Promise.all([
    prisma.membership.count({ where: { userId, status: "active", school: OPEN_SCHOOL } }),
    prisma.membership.count({
      where: {
        userId,
        status: "active",
        school: { OR: [{ status: "suspended" }, { archivedAt: { not: null } }] },
      },
    }),
  ]);
  return { open, closed };
}

// The signed-in user's own schools, for the "choose a school" screen. User-scoped (explicitly
// global across schools): returns only rows belonging to this user.
export async function listMySchools(userId: string) {
  const rows = await prisma.membership.findMany({
    where: { userId, status: "active", school: OPEN_SCHOOL },
    select: { schoolId: true, role: true, school: { select: { name: true } } },
    orderBy: { school: { name: "asc" } },
  });
  return rows.map((r) => ({ schoolId: r.schoolId, schoolName: r.school.name, role: r.role }));
}
