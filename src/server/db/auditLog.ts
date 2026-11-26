import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { SessionContext } from "@/server/auth/types";

import { authorize } from "./actor";
import { prisma } from "./client";
import { tenant } from "./tenant";
import type { Db } from "./types";

export type AuditRow = {
  scope: "school" | "platform";
  schoolId: string | null;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  before: unknown;
  after: unknown;
  meta: unknown;
};

const SENSITIVE_KEYS = new Set([
  "password",
  "token",
  "secret",
  "backupCodes",
  "accessToken",
  "refreshToken",
  "idToken",
]);

// JSON-safe copy with credentials removed, so the audit log never stores secrets.
function toAuditJson(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (key, v) => (SENSITIVE_KEYS.has(key) ? "[redacted]" : v)),
  ) as Prisma.InputJsonValue;
}

// Internal: only src/server/audit.ts calls this.
export async function insertAuditRow(db: Db, row: AuditRow) {
  return db.auditLog.create({
    data: {
      scope: row.scope,
      schoolId: row.schoolId,
      actorUserId: row.actorUserId,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      before: toAuditJson(row.before),
      after: toAuditJson(row.after),
      meta: toAuditJson(row.meta),
    },
  });
}

// Read path: tenant-scoped, newest first. Principal and School Admin only (can → auditLog.read).
// The school's own activity only (scope "school", G-27); platform rows are in listPlatformAudit.
export async function listAuditLog(
  session: SessionContext,
  options: { take?: number; resourceType?: string } = {},
) {
  const { schoolId } = tenant(session);
  await authorize(session, "read", { type: "auditLog" });
  return prisma.auditLog.findMany({
    where: {
      schoolId,
      scope: "school",
      ...(options.resourceType ? { resourceType: options.resourceType } : {}),
    },
    orderBy: { seq: "desc" }, // insertion order: createdAt ties within a transaction
    take: Math.min(options.take ?? 100, 500),
    include: { actor: { select: { id: true, name: true, email: true } } },
  });
}
