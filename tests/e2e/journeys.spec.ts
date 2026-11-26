import { type Page, expect, test } from "@playwright/test";

import { RIVERSIDE_PASSWORD, RIVERSIDE_SCHOOL } from "../../prisma/riverside";

import { chooseSchool, signIn } from "./helpers";

// Week 10, Task 5: the five-journey smoke test on the Riverside demo school (seeded by
// global-setup), phone-sized (the project default). Each journey signs in as that role, walks its
// main screens, checks they render with their key content, and never scroll sideways.

async function as(page: Page, who: string) {
  await signIn(page, who, RIVERSIDE_PASSWORD);
  await chooseSchool(page, RIVERSIDE_SCHOOL.name);
}

async function visit(page: Page, url: string, heading: string | RegExp) {
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, `${url} scrolls sideways`).toBeLessThanOrEqual(page.viewportSize()!.width);
}

test("Teacher journey: today's lessons, register, learners at risk, meetings, messages", async ({
  page,
}) => {
  await as(page, "teacher@riverside.test");
  await visit(page, "/teacher/today", /Today/);
  await visit(page, "/teacher/attendance", /Register|Attendance/);
  await visit(page, "/teacher/learners", "Learners");
  await expect(page.getByRole("list", { name: "Learners by risk" })).toContainText(
    "Lerato Khumalo",
  );
  await visit(page, "/teacher/referrals", "Referrals");
  await visit(page, "/teacher/appointments", "Parent meetings");
  await visit(page, "/teacher/messages", "Messages");
  await visit(page, "/teacher/notices", "Notices");
});

test("HOD journey: exceptions, department pacing, verification, relief", async ({ page }) => {
  await as(page, "hod@riverside.test");
  await expect(page.getByRole("heading", { level: 1, name: "Exceptions" })).toBeVisible();
  await visit(page, "/hod/pacing", /pacing/i);
  await visit(page, "/hod/verification", /Verification|reports/i);
  await visit(page, "/hod/relief", "Relief");
});

test("Principal journey: exceptions with trends, pacing, notices, consent", async ({ page }) => {
  await as(page, "principal@riverside.test");
  await expect(page.getByRole("heading", { level: 1, name: "Exceptions" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Trends, last 4 weeks/ })).toBeVisible();
  await visit(page, "/principal/pacing", /pacing/i);
  await visit(page, "/principal/notices", "Notices");
  await visit(page, "/principal/consent", "Consent forms");
});

test("Parent journey: their child, notices, consent, meetings, messages", async ({ page }) => {
  await as(page, "parent@riverside.test");
  await expect(page.getByRole("heading", { level: 1, name: "Parent home" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Your children" })).toContainText("Sipho Ndlovu");
  await visit(page, "/parent/notices", "Notices");
  await expect(page.getByText("Grade 10 parents' evening")).toBeVisible();
  await visit(page, "/parent/consent", "Consent forms");
  await visit(page, "/parent/appointments", "Meetings with teachers");
  await visit(page, "/parent/messages", "Messages");
});

test("Learner journey: today's lessons and notices", async ({ page }) => {
  await as(page, "learner.riverside");
  await expect(page.getByRole("heading", { level: 1, name: "Today's lessons" })).toBeVisible();
  await visit(page, "/learner/notices", "Notices");
  // A learner never reaches staff screens.
  await page.goto("/teacher/learners");
  await page.waitForURL("**/forbidden");
});
