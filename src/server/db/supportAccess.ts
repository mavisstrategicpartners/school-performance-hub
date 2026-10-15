import "server-only";

import type { z } from "zod";

import { supportExpiry, supportState } from "@/lib/support";
import { supportEntryInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext, SupportContext } from "@/server/auth/types";

import { authorizePlatform } from "./actor";
import { prisma } from "./client";
import { NotFoundError } from "./tenant";
import type { Db } from "./types";

// Support access (G-21): a system admin's elevated, time-boxed, read-only access to ONE school.
// Entry, every page view, and exit (manual or expiry) each write one platform audit row.

export class SupportSessionActiveError extends Error {
  constructor() {
    super("SUPPORT_SESSION_ACTIVE");
  }
}

type OpenSession = {
  id: string;
  systemAdminId: string;
  schoolId: string;
  startedAt: Date;
  expiresAt: Date;
};

const minutes = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 60_000);

// Ends an open session inside `tx`. Claimed with a conditional update, so two requests racing to
// end the same session write one audit row between them. An expired session ends at its expiry
// time: that is when access stopped, whenever the expiry was noticed.
async function endInTx(
  tx: Db,
  open: OpenSession,
  endReason: "manual" | "expired",
  by: SessionContext | { system: string },
  now: Date,
) {
  const endedAt = endReason === "expired" ? open.expiresAt : now;
  const claimed = await tx.supportAccessSession.updateMany({
    where: { id: open.id, endedAt: null },
    data: { endedAt, endReason },
  });
  if (claimed.count !== 1) return false;
  await audit(
    {
      session: { platform: by, schoolId: open.schoolId },
      action: "support_exit",
      resource: { type: "SupportAccessSession", id: open.id },
      before: { endedAt: null },
      after: { endedAt, endReason },
      meta: {
        sessionId: open.id,
        duration: minutes(open.startedAt, endedAt),
        endReason,
        systemAdminId: open.systemAdminId,
        targetSchoolId: open.schoolId,
      },
    },
    tx,
  );
  return true;
}

// Ends every open session of `systemAdminId` inside `tx` (used when the flag is revoked).
export async function endOpenSupportSessionsInTx(
  tx: Db,
  systemAdminId: string,
  by: SessionContext,
) {
  const now = new Date();
  const open = await tx.supportAccessSession.findMany({ where: { systemAdminId, endedAt: null } });
  let ended = 0;
  for (const s of open) {
    const reason = supportState(s, now) === "active" ? "manual" : "expired";
    if (await endInTx(tx, s, reason, by, now)) ended++;
  }
  return ended;
}

// ─── Session resolution (pre-session, explicit exception) ──
// Used only by getSessionContext() for a signed-in system admin. Returns the open, unexpired
// support session, or null. An open session found past its expiry is ended here ("expired"), so
// access stops on the first request after expiresAt even if nobody presses Exit.
export async function resolveSupportForUser(
  userId: string,
  now = new Date(),
): Promise<SupportContext | null> {
  const open = await prisma.supportAccessSession.findFirst({
    where: { systemAdminId: userId, endedAt: null },
    include: { school: { select: { name: true, timezone: true } } },
  });
  if (!open) return null;
  if (supportState(open, now) === "active") {
    return {
      sessionId: open.id,
      schoolId: open.schoolId,
      schoolName: open.school.name,
      schoolTimezone: open.school.timezone,
      reason: open.reason,
      startedAt: open.startedAt,
      expiresAt: open.expiresAt,
    };
  }
  await prisma.$transaction((tx) =>
    endInTx(tx, open, "expired", { system: "support-expiry" }, now),
  );
  return null;
}

// ─── Entry, exit, page views ───────────────────────────────

export async function enterSupport(
  session: SessionContext,
  input: z.input<typeof supportEntryInput>,
) {
  if (session.support) throw new SupportSessionActiveError();
  authorizePlatform(session, "create", { type: "support_access", systemAdminId: session.user.id });
  const data = supportEntryInput.parse(input);
  const now = new Date();
  const expiresAt = supportExpiry(now, data.durationMinutes);

  return prisma.$transaction(async (tx) => {
    // One open session per admin (also a partial unique index). An expired one is closed first.
    const open = await tx.supportAccessSession.findFirst({
      where: { systemAdminId: session.user.id, endedAt: null },
    });
    if (open) {
      if (supportState(open, now) === "active") throw new SupportSessionActiveError();
      await endInTx(tx, open, "expired", { system: "support-expiry" }, now);
    }
    const school = await tx.school.findUnique({
      where: { id: data.schoolId },
      select: { id: true, name: true },
    });
    if (!school) throw new NotFoundError("school");

    const row = await tx.supportAccessSession.create({
      data: {
        systemAdminId: session.user.id,
        schoolId: school.id,
        reason: data.reason,
        startedAt: now,
        expiresAt,
      },
    });
    await audit(
      {
        session: { platform: session, schoolId: school.id },
        action: "support_enter",
        resource: { type: "SupportAccessSession", id: row.id },
        after: row,
        meta: {
          sessionId: row.id,
          reason: data.reason,
          duration: data.durationMinutes,
          targetSchoolId: school.id,
        },
      },
      tx,
    );
    return { ...row, schoolName: school.name };
  });
}

// Manual exit. Ends the admin's open session, whether or not it has already run out (an expired
// one is recorded as "expired"). Returns false when there was nothing to end.
export async function exitSupport(session: SessionContext) {
  authorizePlatform(session, "update", { type: "support_access", systemAdminId: session.user.id });
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const open = await tx.supportAccessSession.findFirst({
      where: { systemAdminId: session.user.id, endedAt: null },
    });
    if (!open) return false;
    const reason = supportState(open, now) === "active" ? "manual" : "expired";
    return endInTx(tx, open, reason, session, now);
  });
}

// One audit row per page view while support mode is active (G-21). No-op outside support mode.
export async function recordSupportView(session: SessionContext, path: string) {
  const support = session.support;
  if (!support) return;
  authorizePlatform(session, "read", { type: "support_access" });
  await prisma.$transaction((tx) =>
    audit(
      {
        session: { platform: session, schoolId: support.schoolId },
        action: "support_view",
        resource: { type: "page", id: path },
        meta: {
          sessionId: support.sessionId,
          reason: support.reason,
          path,
          targetSchoolId: support.schoolId,
        },
      },
      tx,
    ),
  );
}

export async function listSupportSessions(session: SessionContext, take = 20) {
  authorizePlatform(session, "read", { type: "support_access" });
  return prisma.supportAccessSession.findMany({
    orderBy: { startedAt: "desc" },
    take: Math.min(take, 100),
    include: {
      school: { select: { name: true } },
      systemAdmin: { select: { name: true, email: true } },
    },
  });
}
