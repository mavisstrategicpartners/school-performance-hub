import { defineConfig, devices } from "@playwright/test";

import { E2E_ENV, E2E_PORT } from "./tests/e2e/env";

// End-to-end tests run a production build on port 3100 against the sph_test database and the
// local Mailpit inbox, on a phone-sized screen. Requires `pnpm db:up`.
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  // Generous per-test budget: the dev laptop (7.4 GB RAM) runs Docker, a production server and a
  // browser at once. Individual waits keep their own short timeouts, so real hangs still fail fast.
  timeout: 120_000,
  reporter: [["list"]],
  use: {
    ...devices["Pixel 7"],
    baseURL: `http://localhost:${E2E_PORT}`,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `pnpm build && pnpm start -p ${E2E_PORT}`,
    url: `http://localhost:${E2E_PORT}/login`,
    env: E2E_ENV,
    timeout: 300_000,
    reuseExistingServer: false,
  },
});
