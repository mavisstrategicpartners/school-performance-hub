import { type Page, expect, test } from "@playwright/test";

import { ADMIN, SYSADMIN } from "./env";
import {
  PASSWORD,
  acceptInvite,
  fictionalEmail,
  inviteLinkFor,
  query,
  signInAsAdmin,
} from "./helpers";

// System administration end to end (G-21–G-25). Serial: the first test uses the one-time
// set-password link that global setup got from the real `pnpm system:add-admin` script.
test.describe.configure({ mode: "serial" });

async function signInAsSystemAdmin(page: Page) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email or username").fill(SYSADMIN.email);
  await page.getByLabel("Password").fill(SYSADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/system");
}

const school = {
  name: `Fictional Platform School ${Date.now().toString(36)}`,
  adminEmail: fictionalEmail("platform-admin"),
  id: "",
};

test("first system admin sets a password from the bootstrap link and lands on /system", async ({
  page,
}) => {
  const url = process.env.E2E_SYSADMIN_SET_PASSWORD_URL;
  expect(url, "global setup passes the set-password link").toBeTruthy();
  await page.goto(url!);
  await page.waitForURL("**/reset-password?**");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("New password").fill(SYSADMIN.password);
  await page.getByLabel("Type it again").fill(SYSADMIN.password);
  await page.getByRole("button", { name: "Set new password" }).click();
  await page.waitForURL("**/login?reset=1");

  await signInAsSystemAdmin(page);
  await expect(page.getByRole("heading", { name: "System administration" })).toBeVisible();
  const [row] = await query<{ scope: string; schoolId: string | null }>(
    `SELECT a.scope, a."schoolId" FROM "AuditLog" a JOIN "User" u ON u.id = a."actorUserId"
      WHERE u.email = $1 AND a.action = 'session_sign_in'`,
    [SYSADMIN.email],
  );
  expect(row).toEqual({ scope: "platform", schoolId: null });
});

test("system admin creates a school, sees it listed, invites its first School Admin, who accepts and lands on /admin", async ({
  page,
  browser,
}) => {
  await signInAsSystemAdmin(page);
  await page.goto("/system/schools/new");
  await page.waitForLoadState("networkidle");
  await page.locator("#school-name").fill(school.name);
  await page.locator("#school-admin-email").fill(school.adminEmail);
  await page.getByRole("button", { name: "Create school" }).click();
  // The create form lives at /system/schools/new, which the pattern alone would also match.
  await page.waitForURL(
    (url) => /^\/system\/schools\/[^/]+$/.test(url.pathname) && !url.pathname.endsWith("/new"),
    { timeout: 20_000 },
  );
  school.id = page.url().split("/").pop()!;
  await expect(page.getByRole("heading", { name: school.name })).toBeVisible();
  await expect(page.getByRole("list", { name: "Pending staff invitations" })).toContainText(
    school.adminEmail,
  );

  await page.goto("/system/schools");
  await expect(page.getByRole("list", { name: "Schools" })).toContainText(school.name);

  const link = await inviteLinkFor(school.adminEmail);
  const ctx = await browser.newContext();
  const adminPage = await ctx.newPage();
  await acceptInvite(adminPage, link, "Fictional Platform Admin");
  await expect(adminPage).toHaveURL(/\/admin$/);
  await expect(adminPage.getByRole("heading", { name: school.name })).toBeVisible();
  await ctx.close();

  const [created] = await query<{ scope: string; schoolId: string }>(
    `SELECT scope, "schoolId" FROM "AuditLog" WHERE action = 'school_create' AND "resourceId" = $1`,
    [school.id],
  );
  expect(created).toEqual({ scope: "platform", schoolId: school.id });
});

test("a School Admin gets 403 on every /system route", async ({ page }) => {
  await signInAsAdmin(page);
  for (const route of ["/system", "/system/schools", "/system/audit", "/system/support"]) {
    await page.goto(route);
    await page.waitForURL("**/forbidden");
    await expect(page.getByRole("heading", { name: "403: Not allowed" }), route).toBeVisible();
  }
});

test("a suspended school's members cannot sign in", async ({ page, browser }) => {
  await signInAsSystemAdmin(page);
  await page.goto(`/system/schools/${school.id}/suspend`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Suspend school" }).click();
  await expect(page.getByRole("status")).toContainText("is suspended");

  const ctx = await browser.newContext();
  const member = await ctx.newPage();
  await member.goto("/login");
  await member.waitForLoadState("networkidle");
  await member.getByLabel("Email or username").fill(school.adminEmail);
  await member.getByLabel("Password").fill(PASSWORD);
  await member.getByRole("button", { name: "Sign in" }).click();
  // Filter by text: Next's (empty) route announcer is also role="alert".
  await expect(member.getByRole("alert").filter({ hasText: "suspended" })).toContainText(
    "Your school's account is suspended",
  );
  await expect(member).toHaveURL(/\/login/);
  await member.goto("/admin");
  await member.waitForURL("**/login**");
  await ctx.close();
});

test("/system/integrations shows the register and makes no outside network calls", async ({
  page,
  baseURL,
}) => {
  await signInAsSystemAdmin(page);
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/system/integrations");
  await page.waitForLoadState("networkidle");

  await expect(page.getByRole("note")).toHaveText(
    "Register is informational. No integration is active until formally approved and tested.",
  );
  const register = page.getByRole("list", { name: "Integrations register" });
  for (const name of ["SA-SAMS", "d6 Connect", "Snapplify"])
    await expect(register.getByRole("listitem", { name })).toBeVisible();
  await expect(register.getByRole("listitem", { name: "SA-SAMS" })).toContainText("pending");

  const origin = new URL(baseURL!).origin;
  const outside = requests.filter((u) => !u.startsWith(origin) && !u.startsWith("data:"));
  expect(outside, "requests outside the app").toEqual([]);
});

test("support mode: enter for one school, view a page, exit; audit rows record entry, view and exit with the reason", async ({
  page,
}) => {
  const reason = `Fictional e2e ticket ${Date.now().toString(36)}: checking classes`;
  await signInAsSystemAdmin(page);
  await page.goto("/system/support");
  await page.waitForLoadState("networkidle");
  await page.locator("#support-school").selectOption({ label: ADMIN.school });
  await page.locator("#support-reason").fill(reason);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Start support session" }).click();

  const banner = page.getByRole("status", { name: "Support mode" });
  await expect(banner).toContainText(`Support mode active for ${ADMIN.school} until`);

  await page.goto("/system/support/view");
  await expect(page.getByRole("heading", { name: ADMIN.school })).toBeVisible();
  await expect(page.getByRole("status", { name: "Support mode" })).toBeVisible();

  await page.goto("/system/support");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Exit support mode" }).click();
  await page.waitForURL("**/system/support?ended=1");
  await expect(page.getByRole("status", { name: "Support mode" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start support session" })).toBeVisible();

  const [session] = await query<{ id: string; schoolId: string; endReason: string }>(
    `SELECT id, "schoolId", "endReason" FROM "SupportAccessSession" WHERE reason = $1`,
    [reason],
  );
  expect(session.endReason).toBe("manual");
  const rows = await query<{
    action: string;
    schoolId: string;
    resourceId: string | null;
    meta: Record<string, unknown>;
  }>(
    `SELECT action, "schoolId", "resourceId", meta FROM "AuditLog"
      WHERE scope = 'platform' AND meta->>'sessionId' = $1 ORDER BY "createdAt"`,
    [session.id],
  );
  const actions = rows.map((r) => r.action);
  expect(actions[0]).toBe("support_enter");
  expect(actions.at(-1)).toBe("support_exit");
  expect(rows.filter((r) => r.action === "support_view").map((r) => r.resourceId)).toContain(
    "/system/support/view",
  );
  expect(rows.every((r) => r.schoolId === session.schoolId)).toBe(true);
  expect(rows[0].meta.reason).toBe(reason);
  for (const view of rows.filter((r) => r.action === "support_view"))
    expect(view.meta.reason).toBe(reason);
  expect(rows.at(-1)!.meta.endReason).toBe("manual");
});
