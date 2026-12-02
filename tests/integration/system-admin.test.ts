import { beforeAll, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { bootstrapFirstSystemAdmin } from "@/server/auth/bootstrap";
import {
  AuthFlowError,
  acceptInviteAsNewUser,
  completeSignIn,
  resetPassword,
  signIn,
} from "@/server/auth/flows";
import type { SessionContext } from "@/server/auth/types";
import { prisma } from "@/server/db/client";
import { createGrade } from "@/server/db/grade";
import {
  IntegrationNameTakenError,
  archiveIntegration,
  createIntegration,
  listIntegrations,
  unarchiveIntegration,
} from "@/server/db/integration";
import { inviteStaffToSchool, inviteSystemAdmin, listInvitations } from "@/server/db/invitation";
import { getLearnerProfile, listLearners } from "@/server/db/learnerProfile";
import { exportPlatformAuditCsv, listPlatformAudit } from "@/server/db/platformAudit";
import {
  createSchoolAsSystemAdmin,
  getSchoolForPlatform,
  listAllSchools,
  setSchoolStatus,
} from "@/server/db/schoolRegistry";
import {
  SupportSessionActiveError,
  enterSupport,
  exitSupport,
  recordSupportView,
} from "@/server/db/supportAccess";
import { FIRST_SYSTEM_ADMIN_EXISTS, revokeSystemAdmin } from "@/server/db/systemAdmin";
import { ForbiddenError, NotFoundError, SupportReadOnlyError } from "@/server/db/tenant";

import { waitForEmail } from "../helpers/mailpit";
import {
  PASSWORD,
  fictionalEmail,
  schoolWithAdmin,
  sessionFor,
  signInAs,
  uid,
} from "../helpers/fixtures";

// System administration (G-21–G-27). Every system admin in the test run is created in THIS file
// (tests run in order within a file), because the bootstrap must see "no system admin yet".

const platformRows = (where: Record<string, unknown>) =>
  prisma.auditLog.findMany({
    where: { scope: "platform", ...where },
    orderBy: { seq: "asc" },
  });

const tokenFrom = (url: string) => decodeURIComponent(url.match(/reset-password\/([^?]+)/)![1]);

let sysEmail: string;
let sys: SessionContext;
let sysHeaders: Headers;

// A fictional school with one class and one learner, created directly (setup, not under test).
async function schoolWithLearner(label: string) {
  const s = await schoolWithAdmin(label);
  const grade = await prisma.grade.create({
    data: { schoolId: s.school.id, name: "Grade 10", sortOrder: 10 },
  });
  const cls = await prisma.class.create({
    data: { schoolId: s.school.id, gradeId: grade.id, name: "10A", academicYear: 2027 },
  });
  const learner = await prisma.learnerProfile.create({
    data: {
      schoolId: s.school.id,
      classId: cls.id,
      firstName: "Fictional",
      lastName: `Learner ${label}`,
      admissionNumber: uid("adm"),
    },
  });
  return { ...s, learner };
}

describe("first system admin: bootstrap script (G-23)", () => {
  it("succeeds when no system admin exists: user, flag, one platform audit row, set-password link", async () => {
    expect(await prisma.user.count({ where: { isSystemAdmin: true } })).toBe(0);
    sysEmail = fictionalEmail("sysadmin");

    const result = await bootstrapFirstSystemAdmin({ email: sysEmail, name: "Fictional Sys" });

    expect(result.created).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: sysEmail } });
    expect(user.isSystemAdmin).toBe(true);
    const rows = await platformRows({ action: "system_admin_create", resourceId: user.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ scope: "platform", schoolId: null, actorUserId: null });
    expect(rows[0].meta).toMatchObject({ bootstrap: true });
    expect(result.setPasswordUrl).toMatch(/\/api\/auth\/reset-password\/.+callbackURL=/);

    // The one-time link sets the password, and works only once.
    await resetPassword(tokenFrom(result.setPasswordUrl), PASSWORD);
    await expect(resetPassword(tokenFrom(result.setPasswordUrl), PASSWORD)).rejects.toThrow(
      AuthFlowError,
    );
    sysHeaders = await signInAs(sysEmail);
    sys = await sessionFor(sysHeaders);
    expect(sys.user.isSystemAdmin).toBe(true);
    expect(sys.activeSchoolId).toBeNull();
    expect(sys.role).toBeNull();
  });

  it("refuses when a system admin already exists, with the documented message", async () => {
    await expect(bootstrapFirstSystemAdmin({ email: fictionalEmail("second") })).rejects.toThrow(
      FIRST_SYSTEM_ADMIN_EXISTS,
    );
    expect(await prisma.user.count({ where: { isSystemAdmin: true } })).toBe(1);
  });

  it("sign-in lands a system admin on /system and writes a platform row with schoolId null", async () => {
    const { headers, userId } = await signIn(sysEmail, PASSWORD, new Headers());
    expect(await completeSignIn(userId, headers)).toEqual({ to: "/system" });
    const [row] = (await platformRows({ action: "session_sign_in", actorUserId: userId })).slice(
      -1,
    );
    expect(row).toMatchObject({ scope: "platform", schoolId: null });
  });
});

describe("schools and staff invitations", () => {
  it("system admin creates a school → row exists, audit row scope=platform for that school", async () => {
    const { school, firstAdmin } = await createSchoolAsSystemAdmin(sys, {
      name: `Fictional Platform High ${uid("")}`,
      type: "PUBLIC",
    });
    expect(firstAdmin).toBeNull();
    expect(await prisma.school.findUnique({ where: { id: school.id } })).not.toBeNull();
    const rows = await platformRows({ action: "school_create", resourceId: school.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      scope: "platform",
      schoolId: school.id,
      actorUserId: sys.user.id,
    });
  });

  it("system admin invites the first School Admin → invite carries the new school and role admin; accepted → admin membership", async () => {
    const email = fictionalEmail("firstadmin");
    const { school, firstAdmin } = await createSchoolAsSystemAdmin(sys, {
      name: `Fictional New School ${uid("")}`,
      type: "PRIVATE",
      firstAdminEmail: email,
    });
    expect(firstAdmin!.invitation).toMatchObject({
      kind: "school",
      schoolId: school.id,
      role: "admin",
      email,
    });
    const mail = await waitForEmail(email);
    expect(mail.text).toContain(`/accept-invite/${firstAdmin!.invitation.id}`);
    const invRows = await platformRows({
      action: "invitation_create",
      resourceId: firstAdmin!.invitation.id,
    });
    expect(invRows).toHaveLength(1);
    expect(invRows[0].schoolId).toBe(school.id);

    const accepted = await acceptInviteAsNewUser(
      { token: firstAdmin!.invitation.id, name: "Fictional First Admin", password: PASSWORD },
      new Headers(),
    );
    expect(accepted.schoolId).toBe(school.id);
    const membership = await prisma.membership.findFirstOrThrow({
      where: { schoolId: school.id, user: { email } },
    });
    expect(membership.role).toBe("admin");
  });

  it.each(["parent", "learner"])(
    "system admin cannot invite a %s (rejected at validation; nothing written)",
    async (role) => {
      const { school } = await schoolWithAdmin("Target");
      const email = fictionalEmail(role);
      await expect(
        inviteStaffToSchool(sys, school.id, { email, role: role as never }),
      ).rejects.toThrow(ZodError);
      expect(await prisma.invitation.count({ where: { email } })).toBe(0);
    },
  );

  it.each(["principal", "hod", "teacher"] as const)(
    "system admin can invite a %s into any school",
    async (role) => {
      const { school } = await schoolWithAdmin("Target");
      const { invitation } = await inviteStaffToSchool(sys, school.id, {
        email: fictionalEmail(role),
        role,
      });
      expect(invitation).toMatchObject({ schoolId: school.id, role, kind: "school" });
    },
  );
});

describe("more system admins (G-23)", () => {
  let second: { email: string; session: SessionContext };

  it("system admin invites another → accepted → flag true; invite invisible to School Admins", async () => {
    const email = fictionalEmail("sys2");
    const { invitation } = await inviteSystemAdmin(sys, { email });
    expect(invitation).toMatchObject({ kind: "system_admin", schoolId: null, role: null });

    const a = await schoolWithAdmin("Lister");
    const seen = await listInvitations(a.session);
    expect(seen.some((i) => i.id === invitation.id)).toBe(false);

    const accepted = await acceptInviteAsNewUser(
      { token: invitation.id, name: "Fictional Sys Two", password: PASSWORD },
      new Headers(),
    );
    expect(accepted.schoolId).toBeNull();
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.isSystemAdmin).toBe(true);
    expect(await platformRows({ action: "system_admin_create", resourceId: user.id })).toHaveLength(
      1,
    );
    expect(await prisma.membership.count({ where: { userId: user.id } })).toBe(0);
    second = { email, session: await sessionFor(await signInAs(email)) };
  });

  it("cannot revoke themselves", async () => {
    await expect(revokeSystemAdmin(sys, sys.user.id)).rejects.toThrow(ForbiddenError);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: sys.user.id } })).isSystemAdmin,
    ).toBe(true);
  });

  it("can revoke another; the revoked admin loses access on their next request", async () => {
    await revokeSystemAdmin(sys, second.session.user.id);
    const after = await sessionFor(await signInAs(second.email));
    expect(after.user.isSystemAdmin).toBe(false);
    await expect(listAllSchools(after)).rejects.toThrow(ForbiddenError);
    expect(
      await platformRows({ action: "system_admin_revoke", resourceId: after.user.id }),
    ).toHaveLength(1);
  });
});

describe("tenancy: a School Admin is not a system admin", () => {
  it("School Admin of A cannot see, list or suspend School B, or anything platform-level", async () => {
    const a = await schoolWithAdmin("A");
    const b = await schoolWithAdmin("B");
    await expect(listAllSchools(a.session)).rejects.toThrow(ForbiddenError);
    await expect(getSchoolForPlatform(a.session, b.school.id)).rejects.toThrow(ForbiddenError);
    await expect(setSchoolStatus(a.session, b.school.id, "suspended")).rejects.toThrow(
      ForbiddenError,
    );
    await expect(getSchoolForPlatform(a.session, a.school.id)).rejects.toThrow(ForbiddenError);
    await expect(
      createSchoolAsSystemAdmin(a.session, { name: "Fictional Sneaky", type: "PUBLIC" }),
    ).rejects.toThrow(ForbiddenError);
    await expect(listPlatformAudit(a.session)).rejects.toThrow(ForbiddenError);
    await expect(listIntegrations(a.session)).rejects.toThrow(ForbiddenError);
    expect((await prisma.school.findUniqueOrThrow({ where: { id: b.school.id } })).status).toBe(
      "active",
    );
  });

  it("school audit views don't show platform rows", async () => {
    const a = await schoolWithAdmin("Quiet");
    await setSchoolStatus(sys, a.school.id, "suspended");
    await setSchoolStatus(sys, a.school.id, "active");
    const { listAuditLog } = await import("@/server/db/auditLog");
    const rows = await listAuditLog(a.session);
    expect(rows.every((r) => r.scope === "school")).toBe(true);
    expect(rows.some((r) => r.action === "school_suspend")).toBe(false);
  });
});

describe("school lifecycle", () => {
  it("a suspended school can't be entered or signed into by its members; reactivating restores it", async () => {
    const a = await schoolWithAdmin("Suspended");
    await setSchoolStatus(sys, a.school.id, "suspended");

    expect((await sessionFor(a.headers)).activeSchoolId).toBeNull();
    const { headers, userId } = await signIn(a.adminEmail, PASSWORD, new Headers());
    await expect(completeSignIn(userId, headers)).rejects.toThrow("SCHOOL_SUSPENDED");
    expect(await platformRows({ action: "school_suspend", schoolId: a.school.id })).toHaveLength(1);

    await setSchoolStatus(sys, a.school.id, "active");
    const again = await signIn(a.adminEmail, PASSWORD, new Headers());
    expect(await completeSignIn(again.userId, again.headers)).toEqual({ to: "/select-school" });
  });
});

describe("invitation shape CHECK (G-26)", () => {
  const raw = (kind: string, schoolId: string | null, role: string | null) =>
    prisma.$executeRawUnsafe(
      `INSERT INTO "Invitation" (id, kind, "schoolId", email, role, status, "inviterId", "expiresAt")
       VALUES ($1, $2::"InvitationKind", $3, $4, $5::"Role", 'pending', $6, now() + interval '1 day')`,
      uid("inv"),
      kind,
      schoolId,
      fictionalEmail("raw"),
      role,
      sys.user.id,
    );

  it("rejects a school invite with no school, and a system-admin invite with a role", async () => {
    const { school } = await schoolWithAdmin("Check");
    await expect(raw("school", null, "teacher")).rejects.toThrow(/Invitation_kind_shape_check/);
    await expect(raw("school", school.id, null)).rejects.toThrow(/Invitation_kind_shape_check/);
    await expect(raw("system_admin", null, "admin")).rejects.toThrow(/Invitation_kind_shape_check/);
    await expect(raw("system_admin", school.id, null)).rejects.toThrow(
      /Invitation_kind_shape_check/,
    );
  });

  it("accepts both valid shapes", async () => {
    const { school } = await schoolWithAdmin("Check");
    await expect(raw("school", school.id, "teacher")).resolves.toBe(1);
    await expect(raw("system_admin", null, null)).resolves.toBe(1);
  });
});

describe("support mode (G-21): one school, time-boxed, read-only, audited", () => {
  let A: Awaited<ReturnType<typeof schoolWithLearner>>;
  let B: Awaited<ReturnType<typeof schoolWithLearner>>;
  let sessionId: string;

  beforeAll(async () => {
    A = await schoolWithLearner("SupportA");
    B = await schoolWithLearner("SupportB");
  });

  const reason = "Fictional ticket 42: learner list not loading";

  it("denied before support mode: no school content at all", async () => {
    const fresh = await sessionFor(sysHeaders);
    expect(fresh.support).toBeNull();
    await expect(listLearners(fresh)).rejects.toThrow("ACTIVE_SCHOOL_REQUIRED");
  });

  it("entry requires a school, a reason of 10+ characters, at most 120 minutes and confirmation", async () => {
    const base = { schoolId: A.school.id, reason, durationMinutes: 30, confirmed: true as const };
    await expect(enterSupport(sys, { ...base, schoolId: "" })).rejects.toThrow(ZodError);
    await expect(enterSupport(sys, { ...base, reason: "short" })).rejects.toThrow(ZodError);
    await expect(enterSupport(sys, { ...base, durationMinutes: 121 })).rejects.toThrow(ZodError);
    await expect(enterSupport(sys, { ...base, confirmed: false as never })).rejects.toThrow(
      ZodError,
    );
    await expect(enterSupport(sys, { ...base, schoolId: "no-such-school" })).rejects.toThrow(
      NotFoundError,
    );
    expect(await prisma.supportAccessSession.count({ where: { systemAdminId: sys.user.id } })).toBe(
      0,
    );
  });

  it("active: reads School A's learners; cannot read School B's", async () => {
    const row = await enterSupport(sys, {
      schoolId: A.school.id,
      reason,
      durationMinutes: 30,
      confirmed: true,
    });
    sessionId = row.id;
    const s = await sessionFor(sysHeaders);
    expect(s.support).toMatchObject({ sessionId, schoolId: A.school.id, reason });
    expect(s.activeSchoolId).toBe(A.school.id);

    const learners = await listLearners(s);
    expect(learners.map((l) => l.id)).toContain(A.learner.id);
    expect(learners.some((l) => l.id === B.learner.id)).toBe(false);
    expect((await getLearnerProfile(s, A.learner.id)).id).toBe(A.learner.id);
    await expect(getLearnerProfile(s, B.learner.id)).rejects.toThrow(NotFoundError);
  });

  it("cannot write anywhere in support mode, in either school or the platform", async () => {
    const s = await sessionFor(sysHeaders);
    await expect(createGrade(s, { name: "Grade 9", sortOrder: 9 })).rejects.toThrow(
      SupportReadOnlyError,
    );
    await expect(
      createSchoolAsSystemAdmin(s, { name: "Fictional Not Now", type: "PUBLIC" }),
    ).rejects.toThrow(SupportReadOnlyError);
    await expect(setSchoolStatus(s, B.school.id, "suspended")).rejects.toThrow(
      SupportReadOnlyError,
    );
    await expect(
      inviteStaffToSchool(s, B.school.id, { email: fictionalEmail("x"), role: "teacher" }),
    ).rejects.toThrow(SupportReadOnlyError);
    await expect(
      createIntegration(s, { name: uid("Nope "), category: "Test", status: "proposed" }),
    ).rejects.toThrow(SupportReadOnlyError);
    await expect(exportPlatformAuditCsv(s)).rejects.toThrow(SupportReadOnlyError);
    expect(await prisma.grade.count({ where: { schoolId: A.school.id, name: "Grade 9" } })).toBe(0);
  });

  it("a second concurrent session is refused", async () => {
    const s = await sessionFor(sysHeaders);
    const again = { schoolId: B.school.id, reason, durationMinutes: 10, confirmed: true as const };
    await expect(enterSupport(s, again)).rejects.toThrow(SupportSessionActiveError);
    // Even from a stale context that doesn't know about the open session:
    await expect(enterSupport({ ...s, support: null }, again)).rejects.toThrow(
      SupportSessionActiveError,
    );
  });

  it("every page view writes one audit row carrying the support school", async () => {
    const s = await sessionFor(sysHeaders);
    await recordSupportView(s, "/system/support/view");
    await recordSupportView(s, "/system/support/view/learners");
    const views = await platformRows({ action: "support_view", actorUserId: sys.user.id });
    const mine = views.filter((v) => (v.meta as { sessionId?: string }).sessionId === sessionId);
    expect(mine.map((v) => v.resourceId)).toEqual([
      "/system/support/view",
      "/system/support/view/learners",
    ]);
    for (const v of mine) {
      expect(v.schoolId).toBe(A.school.id);
      expect(v.meta).toMatchObject({ reason, targetSchoolId: A.school.id });
    }
  });

  it("expired: access is revoked on the next request, and an exit row (expired) is written", async () => {
    const past = Date.now() - 31 * 60_000;
    await prisma.supportAccessSession.update({
      where: { id: sessionId },
      data: { startedAt: new Date(past), expiresAt: new Date(past + 30 * 60_000) },
    });
    const s = await sessionFor(sysHeaders);
    expect(s.support).toBeNull();
    expect(s.activeSchoolId).toBeNull();
    await expect(listLearners(s)).rejects.toThrow("ACTIVE_SCHOOL_REQUIRED");

    const ended = await prisma.supportAccessSession.findUniqueOrThrow({ where: { id: sessionId } });
    expect(ended.endReason).toBe("expired");
    const exits = await platformRows({ action: "support_exit", resourceId: sessionId });
    expect(exits).toHaveLength(1);
    expect(exits[0].schoolId).toBe(A.school.id);
    expect(exits[0].meta).toMatchObject({ sessionId, endReason: "expired", duration: 30 });
  });

  it("enter, view and exit each wrote a row with the school; a manual exit records 'manual'", async () => {
    const entry = await platformRows({ action: "support_enter", resourceId: sessionId });
    expect(entry).toHaveLength(1);
    expect(entry[0].schoolId).toBe(A.school.id);
    expect(entry[0].meta).toMatchObject({
      sessionId,
      reason,
      duration: 30,
      targetSchoolId: A.school.id,
    });

    const next = await enterSupport(await sessionFor(sysHeaders), {
      schoolId: B.school.id,
      reason: "Fictional ticket 43: a second, separate reason",
      durationMinutes: 5,
      confirmed: true,
    });
    expect(await exitSupport(await sessionFor(sysHeaders))).toBe(true);
    expect((await sessionFor(sysHeaders)).support).toBeNull();
    const exit = await platformRows({ action: "support_exit", resourceId: next.id });
    expect(exit).toHaveLength(1);
    expect(exit[0]).toMatchObject({ schoolId: B.school.id, actorUserId: sys.user.id });
    expect(exit[0].meta).toMatchObject({ endReason: "manual" });
  });

  it("the database caps the time-box at 120 minutes", async () => {
    const now = Date.now();
    await expect(
      prisma.supportAccessSession.create({
        data: {
          systemAdminId: sys.user.id,
          schoolId: A.school.id,
          reason,
          startedAt: new Date(now),
          expiresAt: new Date(now + 121 * 60_000),
        },
      }),
    ).rejects.toThrow(/SupportAccessSession_timebox_check/);
  });
});

describe("integrations register (G-25): archive, never delete", () => {
  const entry = (name: string) => ({ name, category: "Testing", status: "proposed" as const });

  it("archive hides a row; the toggle shows it; each archive/unarchive writes one audit row", async () => {
    const name = uid("Fictional Connector ");
    const row = await createIntegration(sys, entry(name));
    await archiveIntegration(sys, row.id);

    expect((await listIntegrations(sys)).some((r) => r.id === row.id)).toBe(false);
    const all = await listIntegrations(sys, { includeArchived: true });
    expect(all.find((r) => r.id === row.id)?.archivedAt).not.toBeNull();

    await unarchiveIntegration(sys, row.id);
    expect((await listIntegrations(sys)).some((r) => r.id === row.id)).toBe(true);
    for (const action of ["integration_archive", "integration_unarchive"]) {
      const rows = await platformRows({ action, resourceId: row.id });
      expect(rows, action).toHaveLength(1);
      expect(rows[0].meta).toMatchObject({ integrationId: row.id, name });
    }
  });

  it("one active row per name; an archived name can be reused; unarchive blocked on collision", async () => {
    const name = uid("Fictional Duplicate ");
    const first = await createIntegration(sys, entry(name));
    await expect(createIntegration(sys, entry(name))).rejects.toThrow(IntegrationNameTakenError);

    await archiveIntegration(sys, first.id);
    const second = await createIntegration(sys, entry(name));
    expect(second.id).not.toBe(first.id);

    await expect(unarchiveIntegration(sys, first.id)).rejects.toThrow(IntegrationNameTakenError);
    expect(
      (await prisma.integration.findUniqueOrThrow({ where: { id: first.id } })).archivedAt,
    ).not.toBeNull();
  });

  it("the partial unique index itself rejects a second active row", async () => {
    const name = uid("Fictional Raw ");
    await prisma.integration.create({ data: entry(name) });
    await expect(prisma.integration.create({ data: entry(name) })).rejects.toThrow();
  });
});

describe("platform audit log", () => {
  it("lists only platform rows, and the CSV export is itself audited", async () => {
    const rows = await listPlatformAudit(sys);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.scope === "platform")).toBe(true);

    const csv = await exportPlatformAuditCsv(sys);
    expect(csv.split("\r\n")[0]).toBe("createdAt,action,actor,school,resourceType,resourceId,meta");
    expect(csv).toContain("school_create");
    // Times in school time, always labelled: "2026-11-26 14:00:05 SAST".
    expect(csv.split("\r\n")[1]).toMatch(/^"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} SAST",/);
    expect(
      await platformRows({ action: "platform_audit_export", actorUserId: sys.user.id }),
    ).toHaveLength(1);
  });
});
