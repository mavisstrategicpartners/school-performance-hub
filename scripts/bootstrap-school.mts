// Creates a FICTIONAL school and its first School Admin in the local database.
// Usage: pnpm bootstrap:school --name "Fictional High" --slug fictional-high \
//          --admin-email admin@fictional.test --admin-name "Demo Admin" --password "<10+ chars>"
// Fictional data only until the POPIA impact assessment is signed off.
import "dotenv/config";

import { parseArgs } from "node:util";

import { bootstrapSchool } from "@/server/auth/bootstrap";

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    slug: { type: "string" },
    type: { type: "string", default: "PUBLIC" },
    "admin-email": { type: "string" },
    "admin-name": { type: "string", default: "School Admin" },
    password: { type: "string" },
  },
});

const missing = ["name", "slug", "admin-email", "password"].filter(
  (k) => !values[k as keyof typeof values],
);
if (missing.length) {
  console.error(`Missing: ${missing.map((m) => `--${m}`).join(", ")}`);
  process.exit(1);
}
if (values.type !== "PUBLIC" && values.type !== "PRIVATE") {
  console.error("--type must be PUBLIC or PRIVATE");
  process.exit(1);
}

const result = await bootstrapSchool({
  school: { name: values.name!, slug: values.slug!, type: values.type },
  admin: { name: values["admin-name"]!, email: values["admin-email"]!, password: values.password! },
});
console.log(
  `Created school ${result.school.name} (${result.school.id}) with admin ${values["admin-email"]}.`,
);
process.exit(0);
