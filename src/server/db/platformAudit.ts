import "server-only";

import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorizePlatform } from "./actor";
import { prisma } from "./client";

// Platform audit log (G-27): rows with scope "platform" only. School rows (and the learner data in
// their before/after snapshots) are never shown here: that would be routine content access (G-21).

const platformRows = (take: number) =>
  prisma.auditLog.findMany({
    where: { scope: "platform" },
    orderBy: { createdAt: "desc" },
    take,
    include: {
      actor: { select: { name: true, email: true } },
      school: { select: { name: true } },
    },
  });

export async function listPlatformAudit(session: SessionContext, take = 200) {
  authorizePlatform(session, "read", { type: "platform_audit" });
  return platformRows(Math.min(take, 500));
}

const csvCell = (value: unknown) => {
  const text =
    value === null || value === undefined
      ? ""
      : typeof value === "string"
        ? value
        : JSON.stringify(value);
  // Quote everything; neutralise spreadsheet formulas (=, +, -, @) in user-controlled text.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

const CSV_COLUMNS = [
  "createdAt",
  "action",
  "actor",
  "school",
  "resourceType",
  "resourceId",
  "meta",
];

// CSV of the platform log (newest first, up to 5,000 rows). The export itself is audited.
export async function exportPlatformAuditCsv(session: SessionContext) {
  authorizePlatform(session, "export", { type: "platform_audit" });
  const rows = await platformRows(5000);
  await prisma.$transaction((tx) =>
    audit(
      {
        session: { platform: session },
        action: "platform_audit_export",
        resource: { type: "AuditLog" },
        meta: { rows: rows.length, format: "csv" },
      },
      tx,
    ),
  );
  const lines = rows.map((r) =>
    [
      r.createdAt.toISOString(),
      r.action,
      r.actor ? `${r.actor.name} <${r.actor.email}>` : "system",
      r.school?.name ?? "",
      r.resourceType,
      r.resourceId,
      r.meta,
    ]
      .map(csvCell)
      .join(","),
  );
  return [CSV_COLUMNS.join(","), ...lines].join("\r\n") + "\r\n";
}

// G-27 / brief 2c: a system admin's sign-in and sign-out are platform events (schoolId null).
// School members' sign-ins stay out of every audit log (user-global auth events).
export async function recordPlatformSignIn(session: SessionContext) {
  if (!session.user.isSystemAdmin) return;
  await prisma.$transaction((tx) =>
    audit(
      {
        session: { platform: session, schoolId: null },
        action: "session_sign_in",
        resource: { type: "Session" },
      },
      tx,
    ),
  );
}

export async function recordPlatformSignOut(session: SessionContext) {
  if (!session.user.isSystemAdmin) return;
  await prisma.$transaction((tx) =>
    audit(
      {
        session: { platform: session, schoolId: null },
        action: "session_sign_out",
        resource: { type: "Session" },
        meta: session.support ? { endedSupportSessionId: session.support.sessionId } : undefined,
      },
      tx,
    ),
  );
}
