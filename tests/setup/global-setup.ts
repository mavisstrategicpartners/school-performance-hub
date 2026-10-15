import { execSync } from "node:child_process";

import { Client } from "pg";

// Prepares the sph_test database once per `pnpm test` run: create it if missing, apply all
// migrations, then empty every table. Requires the local Docker Postgres (`pnpm db:up`).
const ADMIN_URL = "postgresql://sph:sph_local_dev@localhost:5432/postgres";
const TEST_URL = "postgresql://sph:sph_local_dev@localhost:5432/sph_test?schema=public";

export default async function setup() {
  const admin = new Client({ connectionString: ADMIN_URL });
  try {
    await admin.connect();
  } catch {
    throw new Error(
      "Tests need the local database. Start it with `pnpm db:up` (Docker Desktop must be running).",
    );
  }
  const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'sph_test'");
  if (!rowCount) await admin.query("CREATE DATABASE sph_test");
  await admin.end();

  execSync("pnpm exec prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: TEST_URL },
    stdio: "pipe",
  });

  const db = new Client({ connectionString: TEST_URL });
  await db.connect();
  const { rows } = await db.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
  );
  if (rows.length) {
    await db.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} CASCADE`);
  }
  await db.end();
}
