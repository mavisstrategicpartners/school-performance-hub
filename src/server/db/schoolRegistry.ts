import "server-only";

import type { z } from "zod";

import { schoolCreateInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorizePlatform } from "./actor";
import { prisma } from "./client";
import { inviteStaffToSchool } from "./invitation";
import { ForbiddenError, NotFoundError } from "./tenant";

// The school registry (system admin, G-21): every school's metadata and lifecycle, never its
// content. Counts only; reading a school's people or records needs support mode.

const schoolView = {
  id: true,
  name: true,
  slug: true,
  type: true,
  timezone: true,
  status: true,
  suspendedAt: true,
  archivedAt: true,
  createdAt: true,
} as const;

export async function getPlatformOverview(session: SessionContext) {
  authorizePlatform(session, "read", { type: "school" });
  const [active, suspended, archived, systemAdmins, integrations] = await Promise.all([
    prisma.school.count({ where: { status: "active", archivedAt: null } }),
    prisma.school.count({ where: { status: "suspended", archivedAt: null } }),
    prisma.school.count({ where: { archivedAt: { not: null } } }),
    prisma.user.count({ where: { isSystemAdmin: true } }),
    prisma.integration.count({ where: { archivedAt: null } }),
  ]);
  return {
    schools: active + suspended + archived,
    active,
    suspended,
    archived,
    systemAdmins,
    integrations,
  };
}

export async function listAllSchools(session: SessionContext) {
  authorizePlatform(session, "read", { type: "school" });
  const rows = await prisma.school.findMany({
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
    select: { ...schoolView, _count: { select: { memberships: { where: { status: "active" } } } } },
  });
  return rows.map(({ _count, ...school }) => ({ ...school, memberCount: _count.memberships }));
}

// One school's metadata and member counts by role. No names, no emails.
export async function getSchoolForPlatform(session: SessionContext, schoolId: string) {
  authorizePlatform(session, "read", { type: "school", schoolId });
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: schoolView });
  if (!school) throw new NotFoundError("school");
  const byRole = await prisma.membership.groupBy({
    by: ["role"],
    where: { schoolId, status: "active" },
    _count: { _all: true },
  });
  const memberCounts = Object.fromEntries(byRole.map((r) => [r.role, r._count._all]));
  const memberCount = byRole.reduce((sum, r) => sum + r._count._all, 0);
  return { ...school, memberCounts, memberCount };
}

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "school";

// Creates a school (one platform audit row) and, if given, invites its first School Admin
// (a second audit row, from the invite path). The invitation email is sent after commit.
export async function createSchoolAsSystemAdmin(
  session: SessionContext,
  input: z.input<typeof schoolCreateInput>,
) {
  authorizePlatform(session, "create", { type: "school" });
  const data = schoolCreateInput.parse(input);

  const school = await prisma.$transaction(async (tx) => {
    const base = slugify(data.name);
    let slug = base;
    for (let n = 2; await tx.school.findUnique({ where: { slug }, select: { id: true } }); n++) {
      slug = `${base}-${n}`;
    }
    const school = await tx.school.create({
      data: { name: data.name, slug, type: data.type },
    });
    await audit(
      {
        session: { platform: session, schoolId: school.id },
        action: "school_create",
        resource: { type: "School", id: school.id },
        after: school,
      },
      tx,
    );
    return school;
  });

  const firstAdmin = data.firstAdminEmail
    ? await inviteStaffToSchool(session, school.id, { email: data.firstAdminEmail, role: "admin" })
    : null;
  return { school, firstAdmin };
}

// Suspend (deactivate) or reactivate. A suspended school's members can't sign in to it.
export async function setSchoolStatus(
  session: SessionContext,
  schoolId: string,
  status: "active" | "suspended",
) {
  authorizePlatform(session, status === "suspended" ? "deactivate" : "update", {
    type: "school",
    schoolId,
  });
  return prisma.$transaction(async (tx) => {
    const before = await tx.school.findUnique({ where: { id: schoolId }, select: schoolView });
    if (!before) throw new NotFoundError("school");
    if (before.archivedAt) throw new ForbiddenError("this school is archived");
    if (before.status === status) return before;
    const after = await tx.school.update({
      where: { id: schoolId },
      data: { status, suspendedAt: status === "suspended" ? new Date() : null },
      select: schoolView,
    });
    await audit(
      {
        session: { platform: session, schoolId },
        action: status === "suspended" ? "school_suspend" : "school_reactivate",
        resource: { type: "School", id: schoolId },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}

// Soft archive: the school and all its records stay; nobody can enter it. Not reversible in the UI.
export async function archiveSchool(session: SessionContext, schoolId: string) {
  authorizePlatform(session, "archive", { type: "school", schoolId });
  return prisma.$transaction(async (tx) => {
    const before = await tx.school.findUnique({ where: { id: schoolId }, select: schoolView });
    if (!before) throw new NotFoundError("school");
    if (before.archivedAt) return before;
    const after = await tx.school.update({
      where: { id: schoolId },
      data: { archivedAt: new Date() },
      select: schoolView,
    });
    await audit(
      {
        session: { platform: session, schoolId },
        action: "school_archive",
        resource: { type: "School", id: schoolId },
        before,
        after,
      },
      tx,
    );
    return after;
  });
}
