import { expect, test } from "@playwright/test";

import { RIVERSIDE_PASSWORD, RIVERSIDE_SCHOOL } from "../../prisma/riverside";

import { chooseSchool, query, signIn } from "./helpers";

// Week 10, Task 3 in the browser (Riverside demo school, seeded by global-setup): the parent sees
// their child's referral status and outcome, and nothing staff-only or about another learner.
test("a parent sees their child's referral outcome, never staff notes or other learners", async ({
  page,
}) => {
  const tag = Date.now().toString(36);
  const [sipho] = await query<{ id: string; schoolId: string }>(
    `SELECT id, "schoolId" FROM "LearnerProfile" WHERE "firstName" = 'Sipho' AND "admissionNumber" = 'RHS-001'`,
  );
  const [teacher] = await query<{ id: string }>(
    `SELECT m.id FROM "Membership" m JOIN "User" u ON u.id = m."userId" WHERE u.email = 'teacher@riverside.test'`,
  );
  // A closed referral for Sipho, with staff-only text in its reason and log.
  const referralId = `e2e_ref_${tag}`;
  await query(
    `INSERT INTO "Referral" (id, "schoolId", "learnerId", reason, "ownerMembershipId", "dueDate", status, outcome, "closedByMembershipId", "closedAt", "createdByMembershipId", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, CURRENT_DATE + 7, 'closed', $6, $5, now(), $5, now())`,
    [
      referralId,
      sipho.schoolId,
      sipho.id,
      `STAFF-ONLY reason ${tag}`,
      teacher.id,
      `Sipho has handed in all outstanding work ${tag}.`,
    ],
  );
  await query(
    `INSERT INTO "ReferralEntry" (id, "schoolId", "referralId", kind, body, "authorMembershipId") VALUES ($1, $2, $3, 'evidence', $4, $5)`,
    [`e2e_re_${tag}`, sipho.schoolId, referralId, `STAFF-ONLY note ${tag}`, teacher.id],
  );

  await signIn(page, "parent@riverside.test", RIVERSIDE_PASSWORD);
  await chooseSchool(page, RIVERSIDE_SCHOOL.name);
  const children = page.getByRole("list", { name: "Your children" });
  await expect(children).toContainText("Sipho Ndlovu");
  await expect(children).toContainText(/Attendance/);
  await expect(children).toContainText(`Sipho has handed in all outstanding work ${tag}.`);
  await expect(children).toContainText("Completed");

  // Nothing staff-only, and no other learner, anywhere on the page.
  const html = await page.content();
  expect(html).not.toContain("STAFF-ONLY");
  expect(html).not.toContain("Lerato");
  expect(html).not.toContain("Themba Zulu"); // the referral's owner

  // The staff pages are refused.
  await page.goto(`/teacher/referrals/${referralId}`);
  await page.waitForURL("**/forbidden");
  await page.goto("/teacher/learners");
  await page.waitForURL("**/forbidden");
});
