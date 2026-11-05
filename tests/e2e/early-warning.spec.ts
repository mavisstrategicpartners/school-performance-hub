import { expect, test } from "@playwright/test";

import { ADMIN } from "./env";
import { PASSWORD, chooseSchool, createMemberDirect, query, signIn } from "./helpers";

// Week 8 in the browser: the learner page and the referral hand-off. The structure (department,
// subject, class, learner) is written straight into sph_test; the admin screens that make it are
// covered in home-and-timetable.spec.ts.
test("a teacher refers a learner to another owner: stays on the learner page; the owner sees it; others are refused", async ({
  page,
  browser,
}) => {
  const tag = Date.now().toString(36).slice(-5).toUpperCase();
  const teacher = await createMemberDirect("teacher");
  const hod = await createMemberDirect("hod");
  const membershipOf = async (name: string) =>
    (
      await query<{ id: string }>(
        `SELECT m.id FROM "Membership" m JOIN "User" u ON u.id = m."userId" WHERE u.name = $1`,
        [name],
      )
    )[0].id;
  const [teacherId, hodId] = [await membershipOf(teacher.name), await membershipOf(hod.name)];
  const [{ id: schoolId }] = await query<{ id: string }>(
    `SELECT id FROM "School" WHERE name = $1`,
    [ADMIN.school],
  );
  const ids = { grade: `e2e_g_${tag}`, dept: `e2e_d_${tag}`, subject: `e2e_s_${tag}` };
  const learnerId = `e2e_l_${tag}`;
  await query(
    `INSERT INTO "Grade" (id, "schoolId", name, "sortOrder", "updatedAt") VALUES ($1, $2, $3, 9, now())`,
    [ids.grade, schoolId, `Grade EW ${tag}`],
  );
  await query(
    `INSERT INTO "Department" (id, "schoolId", name, "hodMembershipId", "updatedAt") VALUES ($1, $2, $3, $4, now())`,
    [ids.dept, schoolId, `Sciences ${tag}`, hodId],
  );
  await query(
    `INSERT INTO "Subject" (id, "schoolId", "departmentId", name, "updatedAt") VALUES ($1, $2, $3, $4, now())`,
    [ids.subject, schoolId, ids.dept, `Mathematics ${tag}`],
  );
  await query(
    `INSERT INTO "Class" (id, "schoolId", "gradeId", name, "academicYear", "updatedAt") VALUES ($1, $2, $3, $4, 2027, now())`,
    [`e2e_c_${tag}`, schoolId, ids.grade, `EW${tag}`],
  );
  await query(
    `INSERT INTO "ClassSubject" (id, "schoolId", "classId", "subjectId", "teacherMembershipId", "updatedAt") VALUES ($1, $2, $3, $4, $5, now())`,
    [`e2e_cs_${tag}`, schoolId, `e2e_c_${tag}`, ids.subject, teacherId],
  );
  await query(
    `INSERT INTO "LearnerProfile" (id, "schoolId", "classId", "firstName", "lastName", "admissionNumber", "updatedAt") VALUES ($1, $2, $3, 'Ayanda', $4, $5, now())`,
    [learnerId, schoolId, `e2e_c_${tag}`, `Fictional${tag}`, `EW-${tag}`],
  );

  // The teacher sees the learner on their risk list and opens them.
  await signIn(page, teacher.identifier, PASSWORD);
  await chooseSchool(page, ADMIN.school);
  await page.goto("/teacher/learners");
  await page.getByRole("link", { name: new RegExp(`Ayanda Fictional${tag}`) }).click();
  await page.waitForURL(`**/teacher/learners/${learnerId}`);
  await expect(page.getByRole("heading", { name: `Ayanda Fictional${tag}` })).toBeVisible();

  // Refers them, naming the HOD as owner: stays here, told it was handed over.
  await page.waitForLoadState("networkidle");
  await page.locator("#ref-reason").fill("Missed three maths homeworks in a row");
  await page.locator("#ref-owner").selectOption(hodId);
  await page.getByRole("button", { name: "Create referral" }).click();
  await expect(page.getByRole("status")).toContainText("Referral created and handed to its owner");
  await expect(page).toHaveURL(new RegExp(`/teacher/learners/${learnerId}$`));
  const [{ id: referralId }] = await query<{ id: string }>(
    `SELECT id FROM "Referral" WHERE "learnerId" = $1`,
    [learnerId],
  );
  // The teacher can't open it afterwards (owner, HOD, Principal only).
  await page.goto(`/teacher/referrals/${referralId}`);
  await page.waitForURL("**/forbidden");

  // The owner sees it on their list, opens it and can log an action.
  const hodCtx = await browser.newContext();
  const hodPage = await hodCtx.newPage();
  await signIn(hodPage, hod.identifier, PASSWORD);
  await chooseSchool(hodPage, ADMIN.school);
  await hodPage.goto("/teacher/referrals");
  await hodPage.getByRole("link", { name: new RegExp(`Ayanda Fictional${tag}`) }).click();
  await hodPage.waitForURL(`**/teacher/referrals/${referralId}`);
  await expect(
    hodPage.locator("p", { hasText: "Missed three maths homeworks in a row" }),
  ).toBeVisible();
  await expect(hodPage.getByRole("button", { name: "Add to log" })).toBeVisible();
  await hodCtx.close();

  // The Admin is refused both pages.
  const adminCtx = await browser.newContext();
  const adminPage = await adminCtx.newPage();
  await signIn(adminPage, ADMIN.email, ADMIN.password);
  await chooseSchool(adminPage, ADMIN.school);
  for (const url of [`/teacher/learners/${learnerId}`, `/teacher/referrals/${referralId}`]) {
    await adminPage.goto(url);
    await adminPage.waitForURL("**/forbidden");
  }
  await adminCtx.close();
});
