import "server-only";

import type { z } from "zod";

import { integrationInput } from "@/lib/validation";
import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";

import { authorizePlatform } from "./actor";
import { prisma } from "./client";
import { ForbiddenError, NotFoundError } from "./tenant";
import type { Db } from "./types";

// Integrations register (G-25): informational rows only. Nothing here connects to, calls, or stores
// credentials for any external system. Rows are archived, never deleted; a partial unique index
// allows one ACTIVE row per name.

export class IntegrationNameTakenError extends Error {
  constructor(name: string) {
    super(`An active register entry named "${name}" already exists.`);
  }
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "P2002";

// The partial unique index has no Prisma name, so translate its violation (or a pre-check) here.
async function assertNameFree(db: Db, name: string, exceptId?: string) {
  const clash = await db.integration.findFirst({
    where: { name, archivedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new IntegrationNameTakenError(name);
}

async function translate<T>(name: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error)) throw new IntegrationNameTakenError(name);
    throw error;
  }
}

export async function listIntegrations(
  session: SessionContext,
  options: { includeArchived?: boolean } = {},
) {
  authorizePlatform(session, "read", { type: "integration" });
  return prisma.integration.findMany({
    where: options.includeArchived ? {} : { archivedAt: null },
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
  });
}

export async function createIntegration(
  session: SessionContext,
  input: z.input<typeof integrationInput>,
) {
  authorizePlatform(session, "create", { type: "integration" });
  const data = integrationInput.parse(input);
  return translate(data.name, () =>
    prisma.$transaction(async (tx) => {
      await assertNameFree(tx, data.name);
      const row = await tx.integration.create({ data });
      await audit(
        {
          session: { platform: session },
          action: "integration_create",
          resource: { type: "Integration", id: row.id },
          after: row,
        },
        tx,
      );
      return row;
    }),
  );
}

export async function updateIntegration(
  session: SessionContext,
  id: string,
  input: z.input<typeof integrationInput>,
) {
  authorizePlatform(session, "update", { type: "integration" });
  const data = integrationInput.parse(input);
  return translate(data.name, () =>
    prisma.$transaction(async (tx) => {
      const before = await tx.integration.findUnique({ where: { id } });
      if (!before) throw new NotFoundError("integration");
      if (before.archivedAt) throw new ForbiddenError("archived entries can't be edited");
      await assertNameFree(tx, data.name, id);
      const after = await tx.integration.update({ where: { id }, data });
      await audit(
        {
          session: { platform: session },
          action: "integration_update",
          resource: { type: "Integration", id },
          before,
          after,
        },
        tx,
      );
      return after;
    }),
  );
}

// "Delete" in the permission model; Archive in the UI and in the data. No hard delete exists.
export async function archiveIntegration(session: SessionContext, id: string) {
  authorizePlatform(session, "delete", { type: "integration" });
  return prisma.$transaction(async (tx) => {
    const before = await tx.integration.findUnique({ where: { id } });
    if (!before) throw new NotFoundError("integration");
    if (before.archivedAt) return before;
    const after = await tx.integration.update({ where: { id }, data: { archivedAt: new Date() } });
    await audit(
      {
        session: { platform: session },
        action: "integration_archive",
        resource: { type: "Integration", id },
        before,
        after,
        meta: { integrationId: id, name: before.name },
      },
      tx,
    );
    return after;
  });
}

export async function unarchiveIntegration(session: SessionContext, id: string) {
  authorizePlatform(session, "update", { type: "integration" });
  const existing = await prisma.integration.findUnique({ where: { id }, select: { name: true } });
  if (!existing) throw new NotFoundError("integration");
  return translate(existing.name, () =>
    prisma.$transaction(async (tx) => {
      const before = await tx.integration.findUniqueOrThrow({ where: { id } });
      if (!before.archivedAt) return before;
      await assertNameFree(tx, before.name, id);
      const after = await tx.integration.update({ where: { id }, data: { archivedAt: null } });
      await audit(
        {
          session: { platform: session },
          action: "integration_unarchive",
          resource: { type: "Integration", id },
          before,
          after,
          meta: { integrationId: id, name: before.name },
        },
        tx,
      );
      return after;
    }),
  );
}
