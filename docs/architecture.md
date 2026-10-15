# Architecture

Short reference for anyone working on the codebase. The plan is in [mvp-plan.md](mvp-plan.md);
safeguarding and POPIA decisions are in [governance-decisions.md](governance-decisions.md).

## Shape

One Next.js app (App Router, TypeScript strict) and one PostgreSQL database, accessed through
Prisma 7 with the `pg` driver adapter. No separate services.

```text
prisma/            schema.prisma, migrations/, seed.ts (week 3)
src/
  app/             routes, grouped by role: (teacher) (hod) (principal) (parent) (learner) (admin)
  components/ui/   shadcn/ui
  generated/prisma Prisma client output (generated, not committed)
  server/
    auth/          Better Auth config, permissions.ts            (week 2)
    db/            tenant-scoped data access; client.ts is the only raw Prisma client
    services/      pacing, relief, risk, escalation              (weeks 4–8)
    audit.ts       one function every write calls                (week 3)
  lib/             Zod schemas, date helpers, constants
tests/unit, tests/e2e
docker-compose.yml local Postgres
```

## Tenancy

- **Every school-owned table carries `schoolId`.** The tenant is a `School` row, which doubles as
  Better Auth's "organization".
- **Approved exception:** the auth tables `User`, `Account`, `Verification` and `TwoFactor` are
  global, because one person can belong to more than one school (e.g. a parent with children at two
  schools). A user's link to a school lives on `Membership` (user + school + role). `Session`
  carries `activeSchoolId`, and the data layer reads the tenant from there.
- **Database-level separation for required links.** Every school-owned table has
  `@@unique([schoolId, id])`, and required parent links are composite foreign keys
  `(schoolId, parentId) → Parent(schoolId, id)`. Postgres itself rejects, for example, a `Class`
  pointing at another school's `Grade`.
- **Application-level separation for every query.** All database access goes through
  `src/server/db/`, which injects `where: { schoolId }` from the session (week 2). An ESLint rule
  (`no-restricted-imports` in `eslint.config.mjs`) fails the build if anything outside
  `src/server/db/` imports the Prisma client.
- **Archive, don't delete.** School-owned rows use `archivedAt`; foreign keys use
  `onDelete: Restrict` so history and the audit trail can't be removed by accident.

## Permissions

- Access = role **plus relationship**, never role alone. A teacher sees their own classes
  (via `ClassSubject.teacherMembershipId`), an HOD their department (`Department.hodMembershipId`),
  a parent their linked children (`GuardianLink`, week 3).
- One membership per person per school. An HOD or Principal who also teaches gets teacher rights
  through their `ClassSubject` assignments, not a second role.
- All rules live in `src/server/auth/permissions.ts` as `can(user, action, resource)`, unit-tested
  per role before any screen uses them (week 2). The approved matrix is
  [role-permission-matrix.md](role-permission-matrix.md).

## Audit log

`src/server/audit.ts` (week 3) records who, what, when, and before/after for every create, update,
approval and export. From week 3 onward, a write path without an audit call is not done.

## Known limitations

1. **Optional tenant links use simple foreign keys.** Prisma does not allow composite foreign keys
   on optional relations, so these three links are not protected by the database:
   - `Department.hodMembershipId`
   - `Class.registerTeacherMembershipId`
   - `ClassSubject.teacherMembershipId`

   The same-school check for them is enforced in `src/server/db/`, with a test (week 2).

2. **`Membership.role` is a Postgres enum.** Better Auth can store several comma-separated roles
   in one member row; the MVP uses exactly one role per membership, so the enum is kept. Revisit if
   multi-role memberships are needed after the MVP.

## Better Auth tables (decision G-11)

The auth tables were reconciled against `auth generate` (better-auth 1.7.7, plugins: username,
twoFactor, organization mapped to School/Membership) in migration `better_auth_tables`. Field-by-field
decisions are in `better-auth-schema.diff.txt`. Where we deliberately differ from the generator:

- Enums instead of strings for `School.type`, `Membership.role`, `Membership.status`,
  `Invitation.status`. `Membership.role` has **no default**: the generator's `"member"` is not an MVP
  role, so the auth config must always pass one of our roles.
- `onDelete: Restrict` instead of `Cascade` on School/User → Membership/Invitation (archive, don't
  delete). Deleting a school or user through Better Auth fails by design.
- No `@@map` (tables keep model names); ids keep `@default(cuid())` for the seed.

**`Session.activeSchoolId` is nullable on purpose.** Better Auth creates the session at sign-in,
before any school is chosen; users may have no membership yet, or memberships in two schools.
Tenant safety is enforced in the data layer instead of the schema. Week 2 must deliver:

1. Every school-scoped query in `src/server/db/` refuses to run when `activeSchoolId` is null.
2. Every school-scoped server action checks `activeSchoolId` is set before touching tenant data.
3. A unit test proving a school-scoped call throws when `activeSchoolId` is null.
4. A unit test proving a session with `activeSchoolId` = School B cannot read School A rows.

`Account` stays global: it holds credentials, not tenant data, and Better Auth looks accounts up by
(user, provider) with no school context.

## Learner login (decision G-09)

Learners log in with a school-issued username and password (Better Auth username plugin). Because
Better Auth requires a unique email on every user, learner accounts get a synthetic address:

```text
{username}@learners.{school-slug}.internal
```

- `.internal` is reserved for private use and never resolves, so mail to it cannot be delivered.
- The email-sending wrapper (week 2, Resend) must refuse any address ending in `.internal`, so
  password-reset and notice emails are never attempted for learners. Learner password resets go
  through the school admin.
- The synthetic address is never shown in the UI and can be replaced by a real one later.
- Usernames are unique per school; the school slug in the address keeps them globally unique.

## Environment (decision G-10)

Development is fully local: no Git hosting, no Vercel, no Neon. Local Docker Postgres
(`docker-compose.yml`) is the only database.

- **Merge gate:** `pnpm verify` (Prisma validate, lint, format check, type-check, unit tests,
  production build) must pass before any merge to `main`. `.github/workflows/ci.yml` stays in the
  repo for when a remote is added, but it is not the gate today.
- **Branches:** work on `feat/…`, `fix/…`, `chore/…` branches; merge locally with
  `git merge --no-ff`; tag a release every Friday.
- **Backups:** `pnpm db:backup` writes a `pg_dump` to `backups/` (git-ignored). Run it before each
  merge to `main`.
- Moving to a cloud host for the pilot is a deliberate later step, not a running concern.

## Local setup

See the [README](../README.md).
