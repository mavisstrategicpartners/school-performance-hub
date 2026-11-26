import { execFileSync } from "node:child_process";

import { Client } from "pg";

import resetTestDatabase from "../setup/global-setup";

import { ADMIN, E2E_ENV, SYSADMIN } from "./env";

const runScript = (script: string, args: string[]) =>
  execFileSync(
    process.execPath,
    ["--conditions=react-server", "--import", "tsx", script, ...args],
    {
      env: { ...process.env, ...E2E_ENV },
      stdio: "pipe",
      encoding: "utf8",
    },
  );

// Empty sph_test, then create one fictional school and its School Admin through the real
// bootstrap script (same code path as `pnpm bootstrap:school`), and the first system admin through
// the real `pnpm system:add-admin` script. Then the Riverside demo school, and finally the example
// integrations register rows (the dev seed's three; the seed itself refuses sph_test).
export default async function globalSetup() {
  await resetTestDatabase();
  runScript("scripts/bootstrap-school.mts", [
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
  ]);

  // The Riverside demo school (one account per role, red learner in 10A) for the week 10 journeys.
  runScript("tests/e2e/seed-riverside.mts", []);

  const out = runScript("scripts/system-add-admin.mts", [SYSADMIN.email, "--name", "E2E Sysadmin"]);
  const url = out.match(/https?:\/\/\S+\/reset-password\/\S+/)?.[0];
  if (!url) throw new Error(`system:add-admin printed no set-password link:\n${out}`);
  process.env.E2E_SYSADMIN_SET_PASSWORD_URL = url;

  const db = new Client({ connectionString: E2E_ENV.DATABASE_URL });
  await db.connect();
  await db.query(
    `INSERT INTO "Integration" (id, name, category, status, notes, "updatedAt") VALUES
       ('e2e_int_sasams', 'SA-SAMS', 'Learner records', 'pending', 'Example entry. No connector exists.', now()),
       ('e2e_int_d6', 'd6 Connect', 'Communication', 'proposed', 'Example entry. No connector exists.', now()),
       ('e2e_int_snapplify', 'Snapplify', 'LTSM', 'proposed', 'Example entry. No connector exists.', now())`,
  );
  await db.end();
}
