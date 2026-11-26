# Guards

Tests that protect a whole class of mistake across the codebase, not one feature. Each fails the
moment someone reintroduces the mistake, including in code that doesn't exist yet. They run with
every `pnpm test` / `pnpm verify` (`vitest.config.mts` includes `tests/guards/**`). The detectors
are plain functions in [`detectors.ts`](detectors.ts), so they can also be run against other code,
such as a pre-fix revision.

| Guard           | File                                           | Fails when                                                                                                                                                                            |
| --------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parent sweep    | [`parent-sweep.test.ts`](parent-sweep.test.ts) | A parent calling any staff-only data function gets anything (no data, no staff-only text, no detail in the error); or a function in `src/server/db/` isn't classified in its registry |
| Audit clock     | [`schema.test.ts`](schema.test.ts)             | An audit model's timestamp uses Prisma's `@default(now())` (the app's clock) instead of `dbgenerated("now()")`, or has no `seq`                                                       |
| Date formatting | [`date-format.test.ts`](date-format.test.ts)   | Code in `src/` turns a timestamp into a date or time in UTC or in the server's timezone                                                                                               |

## Parent sweep

Safety invariant: a parent calling a staff-only data function gets nothing, enforced in the data
layer, not only by a page's role check.

- `REGISTRY` classifies every exported function in `src/server/db/`: **swept** (called with a real
  parent session and real ids from a fixture full of planted staff-only text; it must throw a
  `ForbiddenError` naming only the action, or, where marked, return nothing), **parent** (built for
  parents, probed with another family's ids) or **internal** (takes no session).
- A guard test fails on any export missing from the registry, and on stale entries, so a new data
  function can't skip the sweep. Classify it when you add it.
- It found two real leaks on its first run (fcac13a): `listReferralOwners` gave parents the whole
  staff list, and `getTodaysLessons` the term.

## Audit clock

Safety invariant: audit rows are stamped by the database, never the application.

- Prisma's `@default(now())` looks like a database default, but Prisma fills it in itself, in the
  app, at each insert (found in week 10, fixed in ee06cfd). An audit model's `createdAt` must be
  `@default(dbgenerated("now()"))`.
- Postgres `now()` is the transaction's start, so rows written in one transaction share a
  timestamp. Order audit rows by `seq` (a sequence), never by `createdAt`.
- Proven against the schema before ee06cfd: it reports both problems there.

## Date formatting

Safety invariant: every date or time shown to a user, or written to an export, from a timestamp is
in the school's timezone. Use `instantDate`, `formatInstant` or `formatAuditTime` from
`src/lib/dates.ts` (audit times are always labelled, e.g. `2026-11-26 14:00 SAST`). `isoDate()` is
only for date-only (`@db.Date`) columns.

It matches patterns, not one helper's name:

1. `.toISOString()` followed by `.slice`, `.substring`, `.substr`, `.split` or `.replace` (a UTC
   date or time cut from an ISO string, in any file, component or server).
2. `isoDate(x.somethingAt)` or `isoDate(x.at)` (a timestamp field given to the date-only helper).
3. A helper taking a `Date` and passing it straight to `isoDate()`, e.g.
   `const when = (d: Date) => formatDate(isoDate(d))` (the field name is hidden by the parameter).
4. `.toLocaleString()`, `.toLocaleDateString()`, `.toLocaleTimeString()` (the server's timezone).
5. Local-time getters: `.getHours()`, `.getDate()`, `.getDay()`, `.getMonth()`, `.getFullYear()`
   and the like (the server's timezone). Use the `getUTC…` forms on date-only values.
6. `new Intl.DateTimeFormat(…)` with no `timeZone` in its options.

It skips the generated Prisma client and `src/lib/dates.ts` (which implements the safe helpers). A
line that is genuinely safe may opt out with `// date-guard: ok <reason>`. The guard tests itself
on known-bad and known-good lines first, and on the code before week 10's fix it reported 24
findings in 17 files.

## Coming with the timestamptz storage commit

- **Storage:** every `DateTime` column is `@db.Timestamptz(3)`, or `@db.Date` with a comment saying
  why it is date-only.
- **Drift:** `prisma migrate diff` from the migrations to the schema is empty.
