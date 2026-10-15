import { execFileSync } from "node:child_process";

import resetTestDatabase from "../setup/global-setup";

import { ADMIN, E2E_ENV } from "./env";

// Empty sph_test, then create one fictional school and its School Admin through the real
// bootstrap script (same code path as `pnpm bootstrap:school`).
export default async function globalSetup() {
  await resetTestDatabase();
  execFileSync(
    process.execPath,
    [
      "--conditions=react-server",
      "--import",
      "tsx",
      "scripts/bootstrap-school.mts",
      "--name",
      ADMIN.school,
      "--slug",
      "e2e-fictional-high",
      "--admin-email",
      ADMIN.email,
      "--admin-name",
      "E2E Admin",
      "--password",
      ADMIN.password,
    ],
    { env: { ...process.env, ...E2E_ENV }, stdio: "pipe" },
  );
}
