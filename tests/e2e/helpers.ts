import { type Page, expect } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";

import { ADMIN, E2E_ENV } from "./env";

export const PASSWORD = "Fictional-Pass-123";

export function fictionalEmail(label: string) {
  return `${label}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@fictional.test`;
}

// Wait until the page has finished loading its scripts before typing, as a person would.
async function gotoReady(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

export async function signIn(page: Page, identifier: string, password: string) {
  await gotoReady(page, "/login");
  await page.getByLabel("Email or username").fill(identifier);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/select-school");
}

// After choosing a school, "/" routes to the role's home (e.g. /admin, /teacher).
export const HOME = {
  learner: "/learner",
  parent: "/parent",
  teacher: "/teacher",
  hod: "/hod",
  principal: "/principal",
  admin: "/admin",
} as const;

const isRoleHome = (url: URL) => (Object.values(HOME) as string[]).includes(url.pathname);

export async function chooseSchool(page: Page, schoolName: string) {
  await page.getByRole("button", { name: new RegExp(schoolName) }).click();
  await page.waitForURL(isRoleHome);
}

export async function signInAsAdmin(page: Page) {
  await signIn(page, ADMIN.email, ADMIN.password);
  await chooseSchool(page, ADMIN.school);
}

export async function invite(page: Page, email: string, role: string) {
  await gotoReady(page, "/admin/people");
  await page.locator("#invite-email").fill(email);
  await page.locator("#invite-role").selectOption(role);
  await page.getByRole("button", { name: "Send invitation" }).click();
  // The action waits for the SMTP hand-off to Mailpit (~1 s per message via Docker on Windows).
  await expect(page.getByRole("status")).toContainText(`Invitation sent to ${email}`, {
    timeout: 15_000,
  });
}

// Reads the invite link from the local Mailpit inbox.
export async function inviteLinkFor(email: string): Promise<string> {
  const api = "http://localhost:8025/api/v1";
  for (let i = 0; i < 40; i++) {
    const search = await (
      await fetch(`${api}/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    ).json();
    const id = search.messages?.[0]?.ID;
    if (id) {
      const msg = await (await fetch(`${api}/message/${id}`)).json();
      const link = (msg.Text as string).match(/https?:\/\/\S+\/accept-invite\/\S+/)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No invitation email for ${email} in Mailpit`);
}

export async function acceptInvite(page: Page, link: string, name: string) {
  await gotoReady(page, link);
  await page.getByLabel("Your full name").fill(name);
  await page.getByLabel("Choose a password").fill(PASSWORD);
  await page.getByLabel("Type it again").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account and join" }).click();
  await page.waitForURL(isRoleHome);
}

// Test-only: a member with a password login, inserted straight into sph_test. Used where the
// path to create the account isn't what's under test (learners have no invite flow, G-03).
export async function createMemberDirect(role: keyof typeof HOME) {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const userId = `e2e_u_${suffix}`;
  const isLearner = role === "learner";
  const username = isLearner ? `e2elrn${suffix}` : null;
  const email = isLearner
    ? `${username}@learners.e2e-fictional-high.internal`
    : `${role}.${suffix}@fictional.test`;
  const [school] = await query<{ id: string }>(`SELECT id FROM "School" WHERE name = $1`, [
    ADMIN.school,
  ]);
  await query(
    `INSERT INTO "User" (id, name, email, "emailVerified", username, "displayUsername", "updatedAt")
     VALUES ($1, $2, $3, true, $4, $4, now())`,
    [userId, `Fictional ${role} ${suffix}`, email, username],
  );
  await query(
    `INSERT INTO "Account" (id, "userId", "accountId", "providerId", password, "updatedAt")
     VALUES ($1, $2, $2, 'credential', $3, now())`,
    [`e2e_a_${suffix}`, userId, await hashPassword(PASSWORD)],
  );
  await query(
    `INSERT INTO "Membership" (id, "schoolId", "userId", role, "updatedAt") VALUES ($1, $2, $3, $4::"Role", now())`,
    [`e2e_m_${suffix}`, school.id, userId, role],
  );
  return { identifier: username ?? email, name: `Fictional ${role} ${suffix}` };
}

// Direct read of the test database for assertions the UI doesn't show.
export async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = new Client({ connectionString: E2E_ENV.DATABASE_URL });
  await db.connect();
  try {
    return (await db.query(sql, params)).rows as T[];
  } finally {
    await db.end();
  }
}
