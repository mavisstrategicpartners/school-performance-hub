import { expect, test } from "@playwright/test";

import { ADMIN } from "./env";
import { PASSWORD, chooseSchool, createMemberDirect, query, signIn } from "./helpers";

// Week 9 in the browser: a teacher offers a meeting time, a parent books it for their child, the
// teacher confirms, and the parent sees it confirmed. The structure is written straight into
// sph_test (as in early-warning.spec.ts). Messaging is covered by integration tests, which control
// the clock (office hours).
test("a parent books a meeting a teacher offered; the teacher confirms it", async ({
  page,
  browser,
}) => {
  const tag = Date.now().toString(36).slice(-5).toUpperCase();
  const teacher = await createMemberDirect("teacher");
  const parent = await createMemberDirect("parent");
  const membershipOf = async (name: string) =>
    (
      await query<{ id: string }>(
        `SELECT m.id FROM "Membership" m JOIN "User" u ON u.id = m."userId" WHERE u.name = $1`,
        [name],
      )
    )[0].id;
  const [teacherId, parentId] = [await membershipOf(teacher.name), await membershipOf(parent.name)];
  const [{ id: schoolId }] = await query<{ id: string }>(
    `SELECT id FROM "School" WHERE name = $1`,
    [ADMIN.school],
  );
  const ids = { grade: `e2e_pg_${tag}`, dept: `e2e_pd_${tag}`, subject: `e2e_ps_${tag}` };
  const [classId, learnerId] = [`e2e_pc_${tag}`, `e2e_pl_${tag}`];
  await query(
    `INSERT INTO "Grade" (id, "schoolId", name, "sortOrder", "updatedAt") VALUES ($1, $2, $3, 9, now())`,
    [ids.grade, schoolId, `Grade PP ${tag}`],
  );
  await query(
    `INSERT INTO "Department" (id, "schoolId", name, "updatedAt") VALUES ($1, $2, $3, now())`,
    [ids.dept, schoolId, `Languages ${tag}`],
  );
  await query(
    `INSERT INTO "Subject" (id, "schoolId", "departmentId", name, "updatedAt") VALUES ($1, $2, $3, $4, now())`,
    [ids.subject, schoolId, ids.dept, `English ${tag}`],
  );
  await query(
    `INSERT INTO "Class" (id, "schoolId", "gradeId", name, "academicYear", "updatedAt") VALUES ($1, $2, $3, $4, 2027, now())`,
    [classId, schoolId, ids.grade, `PP${tag}`],
  );
  await query(
    `INSERT INTO "ClassSubject" (id, "schoolId", "classId", "subjectId", "teacherMembershipId", "updatedAt") VALUES ($1, $2, $3, $4, $5, now())`,
    [`e2e_pcs_${tag}`, schoolId, classId, ids.subject, teacherId],
  );
  await query(
    `INSERT INTO "LearnerProfile" (id, "schoolId", "classId", "firstName", "lastName", "admissionNumber", "updatedAt") VALUES ($1, $2, $3, 'Lindiwe', $4, $5, now())`,
    [learnerId, schoolId, classId, `Fictional${tag}`, `PP-${tag}`],
  );
  await query(
    `INSERT INTO "GuardianLink" (id, "schoolId", "learnerId", "parentMembershipId") VALUES ($1, $2, $3, $4)`,
    [`e2e_pgl_${tag}`, schoolId, learnerId, parentId],
  );

  // The teacher offers a time a week from now.
  const date = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  await signIn(page, teacher.identifier, PASSWORD);
  await chooseSchool(page, ADMIN.school);
  await page.goto("/teacher/appointments");
  await page.waitForLoadState("networkidle");
  await page.locator("#slot-date").fill(date);
  await page.locator("#slot-start").fill("15:00");
  await page.locator("#slot-end").fill("15:15");
  await page.getByRole("button", { name: "Offer this time" }).click();
  await expect(page.getByRole("status")).toContainText("Slot offered to parents");

  // The parent books it for their child.
  const parentCtx = await browser.newContext();
  const parentPage = await parentCtx.newPage();
  await signIn(parentPage, parent.identifier, PASSWORD);
  await chooseSchool(parentPage, ADMIN.school);
  await parentPage.goto("/parent/appointments");
  await parentPage.waitForLoadState("networkidle");
  const booking = parentPage.getByRole("region", {
    name: new RegExp(`Book for Lindiwe Fictional${tag}`),
  });
  await expect(booking).toContainText(`English ${tag}`);
  await booking.getByLabel("About").selectOption("attendance");
  await booking.getByRole("button", { name: "Request this meeting" }).click();
  await expect(booking.getByRole("status")).toContainText("Request sent");
  const mine = parentPage.getByRole("list", { name: "Your meetings" });
  await expect(mine).toContainText("Waiting for the teacher");

  // The teacher sees the request and confirms it.
  await page.reload();
  const slots = page.getByRole("list", { name: "Upcoming slots" });
  await expect(slots).toContainText(`Lindiwe Fictional${tag}`);
  await expect(slots).toContainText("Waiting for you");
  await slots.getByRole("button", { name: "Confirm" }).click();
  await expect(slots).toContainText("Confirmed");

  // The parent sees it confirmed.
  await parentPage.reload();
  await expect(parentPage.getByRole("list", { name: "Your meetings" })).toContainText("Confirmed");
  await parentCtx.close();
});
