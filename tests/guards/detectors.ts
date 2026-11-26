// The detectors behind the guards in tests/guards/ (see README.md). Plain functions with no
// test-runner imports, so they can also be run against other code, e.g. a pre-fix revision.

// ─── Date formatting ───────────────────────────────────────

export const DATE_PATTERNS: { name: string; re: RegExp }[] = [
  {
    name: "a UTC date or time cut from an ISO string",
    re: /\.toISOString\(\)\s*\.\s*(slice|substring|substr|split|replace)\(/,
  },
  {
    // isoDate() is for date-only columns (stored at UTC midnight). On a timestamp field (…At, or
    // a field named `at`) it gives the UTC date.
    name: "isoDate() on a timestamp field",
    re: /\bisoDate\(\s*[\w.!?[\]()]*?(?:\w+At|\bat)\s*!?\s*\)/,
  },
  {
    // A helper that takes any Date and hands it to isoDate(): `const when = (d: Date) =>
    // formatDate(isoDate(d))`. The field name is hidden behind the parameter, so flag the helper.
    name: "isoDate() on a Date parameter (a helper hiding the field)",
    re: /\(\s*(\w+)\s*:\s*Date\s*\)\s*(?::\s*\w+\s*)?=>.*\bisoDate\(\s*\1\s*\)/,
  },
  {
    name: "toLocale*String() (the server's timezone)",
    re: /\.toLocale(Date|Time)?String\(/,
  },
  {
    name: "a local-time Date getter (the server's timezone)",
    re: /\.(getHours|getMinutes|getSeconds|getDate|getDay|getMonth|getFullYear)\(\)/,
  },
];

// `new Intl.DateTimeFormat(` without a timeZone in its options formats in the server's timezone.
const INTL_START = /new Intl\.DateTimeFormat\(/;
const OPT_OUT = /\/\/ date-guard: ok\b/;

type Finding = { file: string; line: number; rule: string; text: string };

/** Every unsafe date conversion in one source text. */
export function findDateIssues(file: string, source: string): Finding[] {
  const lines = source.split("\n");
  const found: Finding[] = [];
  lines.forEach((text, i) => {
    if (OPT_OUT.test(text) || OPT_OUT.test(lines[i - 1] ?? "")) return;
    for (const { name, re } of DATE_PATTERNS) {
      if (re.test(text)) found.push({ file, line: i + 1, rule: name, text: text.trim() });
    }
    if (INTL_START.test(text)) {
      // The options object: from this line until the call closes (at most 15 lines).
      const call = lines.slice(i, i + 15).join("\n");
      const end = call.indexOf(").format") >= 0 ? call.indexOf(").format") : call.length;
      if (!/\btimeZone\b/.test(call.slice(0, end))) {
        found.push({
          file,
          line: i + 1,
          rule: "Intl.DateTimeFormat without a timeZone (the server's timezone)",
          text: text.trim(),
        });
      }
    }
  });
  return found;
}

// ─── Schema ────────────────────────────────────────────────

export type Model = { name: string; fields: { name: string; line: string }[] };

/** The models in a Prisma schema, with each field's full line. */
export function parseModels(schema: string): Model[] {
  const models: Model[] = [];
  let current: Model | null = null;
  for (const line of schema.split("\n")) {
    const start = line.match(/^model (\w+) \{/);
    if (start) {
      current = { name: start[1], fields: [] };
      models.push(current);
      continue;
    }
    if (current && /^\}/.test(line)) {
      current = null;
      continue;
    }
    const field = line.match(/^\s+(\w+)\s+\S/);
    if (current && field && !line.trim().startsWith("//") && !line.trim().startsWith("@@")) {
      current.fields.push({ name: field[1], line: line.trim() });
    }
  }
  return models;
}

export const isAuditModel = (name: string) => /audit/i.test(name);

/** Audit-model fields stamped by Prisma's app-side now(), and audit models without a seq. */
export function auditClockIssues(schema: string): string[] {
  return parseModels(schema)
    .filter((m) => isAuditModel(m.name))
    .flatMap((m) => [
      ...m.fields
        .filter((f) => /@default\(now\(\)\)/.test(f.line))
        .map((f) => `${m.name}.${f.name} uses @default(now()), the app's clock`),
      ...(m.fields.some((f) => f.name === "seq" && /@default\(autoincrement\(\)\)/.test(f.line))
        ? []
        : [`${m.name} has no seq (insertion order)`]),
    ]);
}
