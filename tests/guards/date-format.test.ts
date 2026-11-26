import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { findDateIssues } from "./detectors";

// Guard: no user-facing date is cut from a timestamp in UTC or in the server's own timezone.
//
// A timestamp (createdAt, closedAt, expiresAt…) is an instant. Turning it into a calendar date or a
// clock time must happen in the school's timezone (src/lib/dates.ts: instantDate, formatInstant,
// formatAuditTime, localDate, localTime). Doing it in UTC shows the wrong day between 00:00 and
// 02:00 SAST; doing it in the server's timezone depends on where the app is hosted.
//
// It scans every .ts/.tsx file in src/ (not the generated Prisma client, not src/lib/dates.ts,
// which implements the safe helpers) for the patterns below. A line may opt out with
// `// date-guard: ok <reason>` when it is genuinely safe.
// See tests/guards/README.md.

const ROOT = join(__dirname, "..", "..");
const SKIP = [/src[\\/]generated[\\/]/, /src[\\/]lib[\\/]dates\.ts$/];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

describe("date guard: timestamps become dates and times in the school's timezone", () => {
  it("catches each unsafe pattern (the guard is live)", () => {
    const bad = [
      `const d = row.createdAt.toISOString().slice(0, 10);`,
      `const t = row.createdAt.toISOString().replace("T", " ");`,
      `{formatDate(isoDate(r.createdAt))}`,
      `{formatDate(isoDate(c.lastAt))}`,
      `const when = (m) => formatDate(isoDate(m.at));`,
      `const when = (d: Date) => formatDate(isoDate(d));`,
      `const weekOf = (d: Date) => mondayOf(isoDate(d));`,
      `{inv.expiresAt.toLocaleDateString()}`,
      `const y = new Date().getFullYear();`,
      `new Intl.DateTimeFormat("en-ZA", { day: "numeric" }).format(d)`,
    ];
    for (const line of bad) {
      expect(findDateIssues("x.tsx", line), line).not.toEqual([]);
    }
  });

  it("leaves the safe forms alone", () => {
    const good = [
      `{formatDate(isoDate(r.dueDate))}`, // a date-only column
      `{formatInstant(r.createdAt)}`,
      `const t = localTime(timezone, now);`,
      `new Intl.DateTimeFormat("en-ZA", { day: "numeric", timeZone }).format(d)`,
      `const y = d.getUTCFullYear();`,
      `const s = d.toISOString(); // a full instant, with its Z`,
    ];
    for (const line of good) expect(findDateIssues("x.tsx", line), line).toEqual([]);
  });

  it("finds nothing unsafe in src/", () => {
    const findings = sourceFiles(join(ROOT, "src"))
      .filter((path) => !SKIP.some((re) => re.test(path)))
      .flatMap((path) =>
        findDateIssues(relative(ROOT, path).replace(/\\/g, "/"), readFileSync(path, "utf8")),
      );
    expect(findings.map((f) => `${f.file}:${f.line}  ${f.rule}  →  ${f.text}`)).toEqual([]);
  });
});
