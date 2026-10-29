import { expect, test } from "@playwright/test";

import { ADMIN } from "./env";
import {
  acceptInvite,
  fictionalEmail,
  invite,
  inviteLinkFor,
  query,
  signInAsAdmin,
} from "./helpers";

const ADMIN_ROUTES = [
  "/admin",
  "/admin/people",
  "/admin/structure",
  "/admin/teaching",
  "/admin/curriculum",
  "/admin/relief",
  "/admin/audit",
];

test("admin invites a Teacher; the email arrives; the Teacher accepts and gets a Teacher membership", async ({
  page,
  browser,
}) => {
  const email = fictionalEmail("teacher");
  await signInAsAdmin(page);
  await invite(page, email, "teacher");

  const link = await inviteLinkFor(email);
  const invitee = await browser.newContext();
  const teacherPage = await invitee.newPage();
  await acceptInvite(teacherPage, link, "Fictional Teacher");
  await expect(teacherPage).toHaveURL(/\/teacher$/);
  await expect(teacherPage.getByRole("heading", { name: "Today's lessons" })).toBeVisible();
  await expect(teacherPage.getByText("Fictional Teacher")).toBeVisible();

  const [membership] = await query<{ role: string; status: string; school: string }>(
    `SELECT m.role, m.status, s.name AS school FROM "Membership" m
       JOIN "User" u ON u.id = m."userId" JOIN "School" s ON s.id = m."schoolId"
      WHERE u.email = $1`,
    [email],
  );
  expect(membership).toEqual({ role: "teacher", status: "active", school: ADMIN.school });

  await page.goto("/admin/people");
  await expect(page.getByRole("list", { name: "Members" })).toContainText(email);
  await invitee.close();
});

test("admin creates Grade → Class → Department → Subject; all listed and all audited", async ({
  page,
}) => {
  const tag = Date.now().toString(36).slice(-4).toUpperCase();
  await signInAsAdmin(page);
  await page.goto("/admin/structure");
  await page.waitForLoadState("networkidle");

  await page.locator("#grade-name").fill(`Grade 8 ${tag}`);
  await page.locator("#grade-order").fill("8");
  await page.getByRole("button", { name: "Add grade" }).click();
  await expect(page.getByRole("list", { name: "Grades" })).toContainText(`Grade 8 ${tag}`);

  await page.locator("#class-name").fill(`8${tag}`);
  await page.locator("#class-grade").selectOption({ label: `Grade 8 ${tag}` });
  await page.getByRole("button", { name: "Add class" }).click();
  await expect(page.getByRole("list", { name: "Classes" })).toContainText(`8${tag}`);

  await page.locator("#dept-name").fill(`Sciences ${tag}`);
  await page.getByRole("button", { name: "Add department" }).click();
  await expect(page.getByRole("list", { name: "Departments" })).toContainText(`Sciences ${tag}`);

  await page.locator("#subject-name").fill(`Physical Sciences ${tag}`);
  await page.locator("#subject-dept").selectOption({ label: `Sciences ${tag}` });
  await page.getByRole("button", { name: "Add subject" }).click();
  await expect(page.getByRole("list", { name: "Subjects" })).toContainText(
    `Physical Sciences ${tag}`,
  );

  await page.goto("/admin/audit");
  const log = page.getByRole("list", { name: "Audit log" });
  for (const action of ["grade.create", "class.create", "department.create", "subject.create"]) {
    await expect(log).toContainText(action);
  }

  const rows = await query<{ action: string; actor: string }>(
    `SELECT a.action, u.email AS actor FROM "AuditLog" a JOIN "User" u ON u.id = a."actorUserId"
      WHERE a."resourceId" IN (
        SELECT id FROM "Grade" WHERE name = $1 UNION ALL SELECT id FROM "Class" WHERE name = $2
        UNION ALL SELECT id FROM "Department" WHERE name = $3 UNION ALL SELECT id FROM "Subject" WHERE name = $4)`,
    [`Grade 8 ${tag}`, `8${tag}`, `Sciences ${tag}`, `Physical Sciences ${tag}`],
  );
  expect(rows.map((r) => r.action).sort()).toEqual([
    "class.create",
    "department.create",
    "grade.create",
    "subject.create",
  ]);
  expect(rows.every((r) => r.actor === ADMIN.email)).toBe(true);
});

// One test per role, so each stays well inside the timeout and a failure names the role.
for (const role of ["teacher", "hod", "principal", "parent"]) {
  test(`${role} cannot reach any admin route`, async ({ page, browser }) => {
    await signInAsAdmin(page);
    const email = fictionalEmail(role);
    await invite(page, email, role);
    const ctx = await browser.newContext();
    const member = await ctx.newPage();
    await acceptInvite(member, await inviteLinkFor(email), `Fictional ${role}`);
    for (const route of ADMIN_ROUTES) {
      await member.goto(route);
      await member.waitForURL("**/forbidden");
      await expect(
        member.getByRole("heading", { name: "403: Not allowed" }),
        `${role} → ${route}`,
      ).toBeVisible();
    }
    await ctx.close();
  });
}

test("signed-out visitors are sent to sign in", async ({ page }) => {
  for (const route of ADMIN_ROUTES) {
    await page.goto(route);
    await page.waitForURL("**/login**");
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  }
});
