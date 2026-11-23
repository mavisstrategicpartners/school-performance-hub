import { expect, test } from "@playwright/test";

import { ADMIN } from "./env";
import {
  HOME,
  PASSWORD,
  acceptInvite,
  chooseSchool,
  createMemberDirect,
  fictionalEmail,
  invite,
  inviteLinkFor,
  signIn,
  signInAsAdmin,
} from "./helpers";

const HEADING: Record<keyof typeof HOME, string> = {
  learner: "Today's lessons",
  parent: "Parent home",
  teacher: "Today's lessons",
  hod: "Exceptions", // the leadership dashboard (week 10)
  principal: "Exceptions",
  admin: ADMIN.school, // the admin overview is titled with the school name
};

test.describe("role-based home", () => {
  test("signed out, / goes to sign in", async ({ page }) => {
    await page.goto("/");
    await page.waitForURL("**/login");
  });

  test("signed in without an active school, / goes to choose a school", async ({ page }) => {
    await signIn(page, ADMIN.email, ADMIN.password);
    await page.goto("/");
    await page.waitForURL("**/select-school");
  });

  for (const role of Object.keys(HOME) as (keyof typeof HOME)[]) {
    test(`${role} lands on ${HOME[role]}`, async ({ page }) => {
      const who =
        role === "admin"
          ? { identifier: ADMIN.email, password: ADMIN.password }
          : { ...(await createMemberDirect(role)), password: PASSWORD };
      await signIn(page, who.identifier, who.password);
      await chooseSchool(page, ADMIN.school);
      await expect(page).toHaveURL(new RegExp(`${HOME[role]}$`));
      await expect(page.getByRole("heading", { name: HEADING[role] })).toBeVisible();

      // "/" keeps routing to the same home, and other roles' homes are refused.
      await page.goto("/");
      await page.waitForURL(`**${HOME[role]}`);
      const other = role === "principal" ? "/teacher" : "/principal";
      await page.goto(other);
      await page.waitForURL("**/forbidden");
    });
  }
});

test("admin builds a timetable (term, period, lesson) and sees it; the teacher sees it in their week", async ({
  page,
  browser,
}) => {
  const tag = Date.now().toString(36).slice(-4).toUpperCase();
  const teacherEmail = fictionalEmail("tt-teacher");

  // A teacher, joined through the real invite flow.
  await signInAsAdmin(page);
  await invite(page, teacherEmail, "teacher");
  const teacherCtx = await browser.newContext();
  const teacherPage = await teacherCtx.newPage();
  await acceptInvite(teacherPage, await inviteLinkFor(teacherEmail), `Timetable Teacher ${tag}`);

  // Structure: grade, class, department, subject, and the subject assigned to the class.
  await page.goto("/admin/structure");
  await page.waitForLoadState("networkidle");
  await page.locator("#grade-name").fill(`Grade 9 ${tag}`);
  await page.locator("#grade-order").fill("9");
  await page.getByRole("button", { name: "Add grade" }).click();
  await expect(page.getByRole("list", { name: "Grades" })).toContainText(`Grade 9 ${tag}`);
  await page.locator("#class-name").fill(`9${tag}`);
  await page.locator("#class-grade").selectOption({ label: `Grade 9 ${tag}` });
  await page.getByRole("button", { name: "Add class" }).click();
  await expect(page.getByRole("list", { name: "Classes" })).toContainText(`9${tag}`);
  await page.locator("#dept-name").fill(`Maths ${tag}`);
  await page.getByRole("button", { name: "Add department" }).click();
  await expect(page.getByRole("list", { name: "Departments" })).toContainText(`Maths ${tag}`);
  await page.locator("#subject-name").fill(`Mathematics ${tag}`);
  await page.locator("#subject-dept").selectOption({ label: `Maths ${tag}` });
  await page.getByRole("button", { name: "Add subject" }).click();
  await expect(page.getByRole("list", { name: "Subjects" })).toContainText(`Mathematics ${tag}`);

  await page.goto("/admin/teaching");
  await page.waitForLoadState("networkidle");
  await page
    .locator("#cs-class")
    .selectOption({ label: `9${tag} (${new Date().getFullYear() + 1})` });
  await page.locator("#cs-subject").selectOption({ label: `Mathematics ${tag}` });
  await page.locator("#cs-teacher").selectOption({ label: `Timetable Teacher ${tag}` });
  await page.getByRole("button", { name: "Save assignment" }).click();
  await expect(page.getByRole("list", { name: "Assignments" })).toContainText(`Mathematics ${tag}`);

  // Term, period, lesson on the timetable screen.
  await page.goto("/admin/timetable");
  await page.waitForLoadState("networkidle");
  await page.locator("#term-number").fill("1");
  await page.locator("#term-name").fill(`Term ${tag}`);
  await page.locator("#term-start").fill("2027-01-14");
  await page.locator("#term-end").fill("2027-03-27");
  await page.getByRole("button", { name: "Add term" }).click();
  await expect(page.getByRole("list", { name: "Terms" })).toContainText(`Term ${tag}`);

  await page.locator("#period-name").fill("Period 1");
  await page.locator("#period-order").fill("1");
  await page.locator("#period-start").fill("07:45");
  await page.locator("#period-end").fill("08:40");
  await page.getByRole("button", { name: "Add period" }).click();
  await expect(page.getByRole("list", { name: "Periods" })).toContainText("Period 1: 07:45–08:40");

  // The form clears after a successful save, so fill it each time.
  const fillLesson = async () => {
    await page
      .locator("#slot-term")
      .selectOption({ label: `${new Date().getFullYear() + 1} Term ${tag}` });
    await page
      .locator("#slot-class")
      .selectOption({ label: `9${tag} (${new Date().getFullYear() + 1})` });
    await page.locator("#slot-subject").selectOption({ label: `Mathematics ${tag}` });
    await page.locator("#slot-teacher").selectOption({ label: `Timetable Teacher ${tag}` });
    await page.locator("#slot-day").selectOption("WEDNESDAY");
    await page.locator("#slot-period").selectOption({ label: "Period 1 (07:45)" });
  };
  const addLesson = page.getByRole("region", { name: "Add a lesson" });
  await fillLesson();
  await page.getByRole("button", { name: "Add lesson" }).click();
  await expect(addLesson.getByRole("status")).toContainText("Lesson added");

  // Booking the same class in the same period again is refused, with a clear message.
  await fillLesson();
  await page.getByRole("button", { name: "Add lesson" }).click();
  await expect(addLesson.getByRole("alert")).toContainText("already has a lesson");

  // Admin view by class shows the lesson on Wednesday.
  await page
    .locator("#view-class")
    .selectOption({ label: `9${tag} (${new Date().getFullYear() + 1})` });
  await page.getByRole("button", { name: "Show" }).click();
  const week = page.getByLabel(`Timetable for 9${tag}`);
  await expect(week.getByRole("region", { name: "Wednesday" })).toContainText(`Mathematics ${tag}`);
  await expect(week.getByRole("region", { name: "Wednesday" })).toContainText(
    `Timetable Teacher ${tag}`,
  );

  // The teacher sees it in their own week, on a phone-sized screen.
  await teacherPage.goto("/teacher/timetable");
  const mine = teacherPage.getByLabel("My week");
  await expect(mine.getByRole("region", { name: "Wednesday" })).toContainText(`Mathematics ${tag}`);
  await expect(mine.getByRole("region", { name: "Wednesday" })).toContainText(`9${tag}`);
  await expect(mine.getByRole("region", { name: "Monday" })).toContainText("Free");
  const width = await teacherPage.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(teacherPage.viewportSize()!.width); // no sideways scrolling
  await teacherCtx.close();
});

test("timetable pages work at 360px wide", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await ctx.newPage();
  await signIn(page, ADMIN.email, ADMIN.password);
  await chooseSchool(page, ADMIN.school);
  await page.goto("/admin/timetable");
  await expect(
    page.getByRole("heading", { name: "Timetable", exact: true, level: 1 }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await ctx.close();
});
