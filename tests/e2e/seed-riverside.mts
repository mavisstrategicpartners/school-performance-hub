// Test-only: writes the Riverside High School demo school into the e2e database (sph_test), using
// the same writer as `pnpm db:seed` (prisma/riverside.ts). Run by tests/e2e/global-setup.ts after
// the database is emptied. Refuses any database but sph_test.
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";

import { PrismaClient } from "../../src/generated/prisma/client";

import { RIVERSIDE_PASSWORD, seedRiverside } from "../../prisma/riverside";

const url = process.env.DATABASE_URL ?? "";
if (!/\/sph_test(\?|$)/.test(url)) {
  console.error("seed-riverside.mts only writes to the test database (sph_test).");
  process.exit(1);
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const { schoolId } = await seedRiverside(prisma, {
  passwordHash: await hashPassword(RIVERSIDE_PASSWORD),
});
console.log(`Riverside High School seeded for e2e (${schoolId})`);
await prisma.$disconnect();
