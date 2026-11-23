import { expect, test } from "@playwright/test";

import { RIVERSIDE_PASSWORD, RIVERSIDE_SCHOOL } from "../../prisma/riverside";

import { chooseSchool, query, signIn } from "./helpers";

// Week 10 in the browser, on the Riverside demo school (seeded by global-setup): the HOD's
// exceptions dashboard, and "Start a referral" from a red learner (human-initiated, pre-filled).

test("an HOD starts a referral from a red learner: pre-filled, then created by them", async ({
  page,
}) => {
  await signIn(page, "hod@riverside.test", RIVERSIDE_PASSWORD);
  await chooseSchool(page, RIVERSIDE_SCHOOL.name);

  // Their home is the exceptions dashboard, for their department.
  await expect(page.getByRole("heading", { name: "Exceptions", level: 1 })).toBeVisible();
  await expect(page.getByText("Mathematics & Sciences")).toBeVisible();

  // The risk list: Lerato is red, with a "Start a referral" link.
  await page.goto("/teacher/learners");
  const before = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM "Referral" r JOIN "LearnerProfile" l ON l.id = r."learnerId" WHERE l."firstName" = 'Lerato'`,
  );
  await page.getByRole("link", { name: "Start a referral for Lerato Khumalo" }).click();
  await page.waitForURL(/\/teacher\/referrals\/new\?source=risk/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Lerato Khumalo");
  await expect(page.getByText(/Started from: Learner risk list: At risk/)).toBeVisible();
  await expect(page.locator("#ref-reason")).toHaveValue(/Absent \d+ of \d+ school days/);

  // Opening the form created nothing.
  const opened = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM "Referral" r JOIN "LearnerProfile" l ON l.id = r."learnerId" WHERE l."firstName" = 'Lerato'`,
  );
  expect(opened[0].n).toBe(before[0].n);

  // The HOD assigns the Teacher as owner, sets a deadline and creates it.
  await page.waitForLoadState("networkidle");
  await page.locator("#ref-owner").selectOption({ label: "Themba Zulu (Teacher)" });
  const due = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await page.locator("#ref-due").fill(due);
  await page.getByRole("button", { name: "Create referral" }).click();
  // The HOD can read it (their department), so it opens.
  await page.waitForURL(/\/teacher\/referrals\/(?!new)[^/?]+$/);
  // Wait for the referral page itself (its log), then check its details.
  await expect(page.getByRole("heading", { name: "Log", level: 2 })).toBeVisible();
  // Next keeps the form page mounted but hidden after navigating, so count visible ones only.
  await expect(
    page.getByText(/Started from: Learner risk list/).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(page.getByText("Owner Themba Zulu")).toBeVisible();

  const after = await query<{ source: string; owner: string }>(
    `SELECT r.source::text AS source, u.name AS owner FROM "Referral" r
       JOIN "LearnerProfile" l ON l.id = r."learnerId"
       JOIN "Membership" m ON m.id = r."ownerMembershipId" JOIN "User" u ON u.id = m."userId"
     WHERE l."firstName" = 'Lerato' ORDER BY r."createdAt" DESC LIMIT 1`,
  );
  expect(after[0]).toEqual({ source: "risk", owner: "Themba Zulu" });
});

test("the Principal sees all five exception lists and exports one as CSV (audited)", async ({
  page,
}) => {
  await signIn(page, "principal@riverside.test", RIVERSIDE_PASSWORD);
  await chooseSchool(page, RIVERSIDE_SCHOOL.name);
  await expect(page.getByRole("heading", { name: "Exceptions", level: 1 })).toBeVisible();
  await expect(page.getByText("Whole school")).toBeVisible();
  for (const name of [
    "Curriculum delays",
    "Uncovered classes today",
    "Open verifications",
    "Overdue referrals",
    "Pending appointments",
  ]) {
    await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: /Trends, last 4 weeks/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );

  // Export goes through the audited route (requested directly: a list may be empty in the demo).
  const response = await page.request.get("/teacher/exceptions/export/referrals");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/csv");
  expect((await response.text()).split("\r\n")[0]).toBe(
    '"learner","class","owner","dueDate","daysOverdue"',
  );
  const audit = await query<{ meta: { list: string } }>(
    `SELECT a.meta FROM "AuditLog" a JOIN "User" u ON u.id = a."actorUserId"
     WHERE a.action = 'dashboard.export' AND u.email = 'principal@riverside.test'`,
  );
  expect(audit.map((a) => a.meta.list)).toContain("referrals");

  // A teacher can't export.
  await page.context().clearCookies();
  await signIn(page, "teacher@riverside.test", RIVERSIDE_PASSWORD);
  await chooseSchool(page, RIVERSIDE_SCHOOL.name);
  expect((await page.request.get("/teacher/exceptions/export/referrals")).status()).toBe(403);
});
