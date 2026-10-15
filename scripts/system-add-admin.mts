// Creates the FIRST system administrator. The only route to one (G-23); refuses once any exists.
// Usage: pnpm system:add-admin <email> [--name "Full Name"]
// Prints a one-time set-password URL (valid 1 hour). Further system admins are invited in-app at
// /system/admins. Fictional data only until the POPIA impact assessment is signed off.
import "dotenv/config";

import { parseArgs } from "node:util";

import { bootstrapFirstSystemAdmin } from "@/server/auth/bootstrap";
import { FirstSystemAdminExistsError } from "@/server/db/systemAdmin";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { name: { type: "string" } },
});

const email = positionals[0];
if (!email || !email.includes("@")) {
  console.error('Usage: pnpm system:add-admin <email> [--name "Full Name"]');
  process.exit(1);
}

try {
  const result = await bootstrapFirstSystemAdmin({ email, name: values.name });
  console.log(
    `${result.created ? "Created" : "Promoted existing"} user ${email.toLowerCase()} as the first system administrator.`,
  );
  console.log("Set a password within 1 hour using this one-time link:");
  console.log(result.setPasswordUrl);
  process.exit(0);
} catch (error) {
  if (error instanceof FirstSystemAdminExistsError) {
    console.error(error.message);
    process.exit(2);
  }
  throw error;
}
