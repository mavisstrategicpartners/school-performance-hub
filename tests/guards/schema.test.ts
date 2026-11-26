import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { auditClockIssues, isAuditModel, parseModels } from "./detectors";

// Guards on prisma/schema.prisma. See tests/guards/README.md.
//
// Audit timestamps come from the database clock, never the application. Prisma's
// `@default(now())` looks like a database default but is filled in by Prisma, in the app, at each
// insert (found in week 10: ee06cfd). An audit model's createdAt must be
// `@default(dbgenerated("now()"))`, and it is ordered by `seq`, not createdAt.

const SCHEMA = readFileSync(join(__dirname, "..", "..", "prisma", "schema.prisma"), "utf8");

describe("schema guard: audit timestamps come from the database clock", () => {
  it("catches @default(now()) and a missing seq on an audit model (the guard is live)", () => {
    const bad = `model AuditLog {
  id        String   @id
  createdAt DateTime @default(now())
}`;
    expect(auditClockIssues(bad)).toEqual([
      "AuditLog.createdAt uses @default(now()), the app's clock",
      "AuditLog has no seq (insertion order)",
    ]);
  });

  it("the schema's audit model is database-stamped and sequenced", () => {
    expect(parseModels(SCHEMA).some((m) => isAuditModel(m.name))).toBe(true);
    expect(auditClockIssues(SCHEMA)).toEqual([]);
  });

  it("the schema says why, above the audit model's createdAt", () => {
    expect(SCHEMA).toMatch(/The database clock, on purpose[\s\S]{0,400}dbgenerated\("now\(\)"\)/);
  });
});
