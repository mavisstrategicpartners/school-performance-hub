import { describe, expect, it } from "vitest";

import { audit } from "@/server/audit";
import type { SessionContext } from "@/server/auth/types";
import type { Db } from "@/server/db/types";

// audit() against a fake transaction client: checks the row shape without a database.
function fakeDb() {
  const rows: Record<string, unknown>[] = [];
  const db = {
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        rows.push(data);
        return data;
      },
    },
  } as unknown as Db;
  return { db, rows };
}

const sysadmin = (support: SessionContext["support"] = null): SessionContext => ({
  user: {
    id: "u-sys",
    name: "Sys",
    email: "sys@fictional.test",
    username: null,
    isSystemAdmin: true,
  },
  activeSchoolId: support?.schoolId ?? null,
  role: null,
  membershipId: null,
  support,
});

const supportCtx = {
  sessionId: "sup1",
  schoolId: "s1",
  schoolName: "Fictional High",
  schoolTimezone: "Africa/Johannesburg",
  reason: "Investigating a timetable bug",
  startedAt: new Date(),
  expiresAt: new Date(Date.now() + 30 * 60_000),
};

describe("platform audit rows", () => {
  it("a platform action with no school writes schoolId = null and scope = platform", async () => {
    const { db, rows } = fakeDb();
    await audit(
      {
        session: { platform: sysadmin() },
        action: "system_admin_invite",
        resource: { type: "Invitation" },
      },
      db,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      scope: "platform",
      schoolId: null,
      actorUserId: "u-sys",
      action: "system_admin_invite",
    });
  });

  it("sign-in by a system admin with no active school is platform-scoped, schoolId null", async () => {
    const { db, rows } = fakeDb();
    await audit(
      {
        session: { platform: sysadmin(), schoolId: null },
        action: "session_sign_in",
        resource: { type: "Session" },
      },
      db,
    );
    expect(rows[0]).toMatchObject({ scope: "platform", schoolId: null, action: "session_sign_in" });
  });

  it("a platform action on a school keeps scope = platform and records the school", async () => {
    const { db, rows } = fakeDb();
    await audit(
      {
        session: { platform: sysadmin(), schoolId: "s1" },
        action: "school_create",
        resource: { type: "School", id: "s1" },
      },
      db,
    );
    expect(rows[0]).toMatchObject({ scope: "platform", schoolId: "s1" });
  });

  it("a system process (bootstrap) has no actor and says which process in meta", async () => {
    const { db, rows } = fakeDb();
    await audit(
      {
        session: { platform: { system: "system:add-admin" } },
        action: "system_admin_create",
        resource: { type: "User", id: "u1" },
        meta: { bootstrap: true },
      },
      db,
    );
    expect(rows[0]).toMatchObject({
      scope: "platform",
      schoolId: null,
      actorUserId: null,
      meta: { system: "system:add-admin", bootstrap: true },
    });
  });

  it("school rows keep scope = school", async () => {
    const { db, rows } = fakeDb();
    await audit(
      {
        session: { system: "bootstrap", schoolId: "s1" },
        action: "school.create",
        resource: { type: "School" },
      },
      db,
    );
    expect(rows[0]).toMatchObject({ scope: "school", schoolId: "s1" });
  });

  it("support mode: only exit, page views and sign-out may be audited; any other write is refused", async () => {
    const { db, rows } = fakeDb();
    const s = sysadmin(supportCtx);
    for (const action of ["support_view", "support_exit", "session_sign_out"]) {
      await audit(
        { session: { platform: s, schoolId: "s1" }, action, resource: { type: "x" } },
        db,
      );
    }
    expect(rows.map((r) => r.action)).toEqual(["support_view", "support_exit", "session_sign_out"]);

    await expect(
      audit({ session: s, action: "grade.create", resource: { type: "Grade" } }, db),
    ).rejects.toThrow(/support mode is read-only/);
    await expect(
      audit(
        { session: { platform: s }, action: "integration_create", resource: { type: "I" } },
        db,
      ),
    ).rejects.toThrow(/support mode is read-only/);
    expect(rows).toHaveLength(3);
  });
});
