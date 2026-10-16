import { type Page, expect, test } from "@playwright/test";

import { signInAsAdmin } from "./helpers";

// Brand pass (v0.4.1): the logo is placed, and keyboard focus always shows the brand ring.

test("the logo appears on /login and in the app header after sign-in", async ({ page }) => {
  await page.goto("/login");
  const loginLogo = page.getByTestId("brand-logo");
  await expect(loginLogo).toBeVisible();
  await expect(loginLogo).toHaveAttribute("alt", "MSP");
  await expect(page.getByText("School Performance Hub", { exact: true })).toBeVisible();
  expect(await loginLogo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  await signInAsAdmin(page);
  const header = page.locator("header");
  const headerLogo = header.getByTestId("brand-logo");
  await expect(headerLogo).toBeVisible();
  await expect(headerLogo).toHaveAttribute("alt", "MSP");
  expect(await headerLogo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  // Logo links home; "/" routes each person to their own area.
  await expect(header.getByRole("link", { name: "School Performance Hub home" })).toHaveAttribute(
    "href",
    "/",
  );
});

// The colour the theme resolves --ring to, in the browser's own serialisation (so the test checks
// "uses the ring token", not a hex value).
async function ringColour(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--ring)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
}

async function focusedStyle(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const s = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      label: el.getAttribute("name") ?? el.textContent?.trim() ?? "",
      outlineStyle: s.outlineStyle,
      outlineWidth: parseFloat(s.outlineWidth),
      outlineColor: s.outlineColor,
      boxShadow: s.boxShadow,
    };
  });
}

test("tabbing through /login shows a visible brand focus ring on every stop", async ({ page }) => {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  const ring = await ringColour(page);
  expect(ring).not.toBe("");

  // Tab through the page: the header logo isn't here, so the stops are the form and the links.
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    const f = await focusedStyle(page);
    if (f.tag === "body" || f.tag.includes("-")) continue; // page end, or a framework custom element
    seen.push(`${f.tag}:${f.label}`);
    // Buttons animate their ring in (transition-all), so poll rather than read once.
    await expect
      .poll(
        async () => {
          const now = await focusedStyle(page);
          const outlined =
            now.outlineStyle !== "none" && now.outlineWidth >= 2 && now.outlineColor === ring;
          const ringed =
            now.boxShadow !== "none" && now.boxShadow.includes(`${ring} 0px 0px 0px 3px`);
          return outlined || ringed ? "visible brand ring" : JSON.stringify(now);
        },
        { message: `${f.tag} "${f.label}" focus ring`, timeout: 2_000 },
      )
      .toBe("visible brand ring");
  }
  // At least the two inputs, the submit button and the forgot-password link were checked.
  expect(seen.some((s) => s.startsWith("input:identifier"))).toBe(true);
  expect(seen.some((s) => s.startsWith("input:password"))).toBe(true);
  expect(seen.some((s) => s.startsWith("button:"))).toBe(true);
  expect(seen.some((s) => s.startsWith("a:"))).toBe(true);
});
