import { expect, test } from "@playwright/test";

import { ADMIN } from "./env";

// Low-cost phones on mobile data may submit before JavaScript has loaded. The sign-in form must
// still work then. (Pages after sign-in stream their content behind Suspense, which needs JS to
// display, so this checks the sign-in itself: valid session and the redirect.)
test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("sign-in works (progressive enhancement)", async ({ page, context }) => {
    await page.goto("/login");
    await page.getByLabel("Email or username").fill(ADMIN.email);
    await page.getByLabel("Password").fill(ADMIN.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/select-school");
    const cookies = await context.cookies();
    expect(cookies.some((c) => c.name.endsWith("session_token"))).toBe(true);
  });

  test("a wrong password does not sign in", async ({ page, context }) => {
    await page.goto("/login");
    await page.getByLabel("Email or username").fill(ADMIN.email);
    await page.getByLabel("Password").fill("not-the-password-123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForLoadState("load");
    expect(new URL(page.url()).pathname).toBe("/login");
    expect((await context.cookies()).some((c) => c.name.endsWith("session_token"))).toBe(false);
  });
});
