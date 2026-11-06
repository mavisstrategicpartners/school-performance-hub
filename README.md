# School Performance Hub

Multi-tenant, role-based school performance platform. The MVP proves one accountability loop: a
lesson is scheduled → delivered or flagged → verified by an HOD → acted on → visible to leadership.

**Fictional data only.** No real learner or staff data until the POPIA impact assessment is signed off.

- Plan: [docs/mvp-plan.md](docs/mvp-plan.md)
- Architecture: [docs/architecture.md](docs/architecture.md)
- Governance decisions: [docs/governance-decisions.md](docs/governance-decisions.md)
- Role matrix: [docs/role-permission-matrix.md](docs/role-permission-matrix.md)

## Local setup

Requires Node.js 24 LTS, pnpm, and Docker Desktop.

```bash
cp .env.example .env  # then set BETTER_AUTH_SECRET
pnpm install          # also runs prisma generate
pnpm db:up            # start local Postgres + Mailpit in Docker
pnpm db:deploy        # apply migrations
pnpm bootstrap:school --name "Fictional High" --slug fictional-high \
  --admin-email admin@fictional.test --admin-name "Demo Admin" --password "<10+ characters>"
pnpm dev              # http://localhost:3000 — sign in, choose the school, open School setup
```

Email (invitations, password resets) lands in Mailpit at http://localhost:8025.
Fictional schools and people only.

### Fictional seed school

`pnpm db:seed` adds **Umthombo High School** to the dev database (never the test database):
20 staff, 150 learners, 120 parents and a full 2027 Term 1 timetable. Safe to re-run. Every seeded
account uses the dev-only password **`Seed-Umthombo-2027!`**:

| Role         | Sign in with                                                                            |
| ------------ | --------------------------------------------------------------------------------------- |
| Principal    | `principal@umthombo-high.test` (Thabo Mokoena)                                          |
| School Admin | `admin@umthombo-high.test` (Zanele Mahlangu)                                            |
| HODs         | `hod.sciences@umthombo-high.test`, `hod.languages@umthombo-high.test`                   |
| Teachers     | `teacher01@umthombo-high.test` … `teacher16@umthombo-high.test` (13–16 have no lessons) |
| Parents      | `parent001@umthombo-high.test` … `parent120@umthombo-high.test`                         |
| Learners     | username `umh0001` … `umh0150`                                                          |
| System admin | `platform@umthombo-high.test` (Naledi Khumalo; dev seed only; see below)                |

The seed also adds three example integrations register rows (SA-SAMS, d6 Connect, Snapplify).
Nothing connects to them.

### Demo school for presentations: Riverside High School

`pnpm db:seed` also adds **Riverside High School** (public), a separate, small school with one
account per role and every module populated (`prisma/riverside.ts`). Every Riverside account uses
the password **`Password123!`**:

| Role         | Sign in with                                      |
| ------------ | ------------------------------------------------- |
| School Admin | `admin@riverside.test` (Ayesha Patel)             |
| Principal    | `principal@riverside.test` (David Nkosi)          |
| HOD          | `hod@riverside.test` (Grace Mahlangu)             |
| Teacher      | `teacher@riverside.test` (Themba Zulu, class 10A) |
| Parent       | `parent@riverside.test` (Nomsa Ndlovu)            |
| Learner      | username `learner.riverside` (Sipho Ndlovu, 10A)  |

The parent is linked to Sipho. Registers, missed work and meeting slots are dated from the day the
seed runs, so **re-run `pnpm db:seed` on the morning of a demo**. Lessons appear on school days in
2026 Term 4 (13 Oct – 9 Dec 2026) and 2027 Term 1 (13 Jan – 26 Mar 2027).

## System administrators

A system administrator creates and supports schools (G-21). It's a flag on the user
(`User.isSystemAdmin`, G-22), not a school role, and it never gives routine access to a school's
content. Reading a school's records needs a support session at `/system/support`. A session covers
one school, lasts at most 120 minutes, is read-only, and every page view is audited.

### The first system administrator: bootstrap only

`pnpm system:add-admin <email>` is the **only** way to create the first system administrator
(G-23). There is no in-app path.

```bash
pnpm system:add-admin ops@fictional.test --name "Fictional Ops"
```

- It refuses if **any** system administrator already exists, and points you to the in-app invite at
  `/system/admins`.
- It creates the user if missing, sets the flag, and writes one platform audit row
  (`scope = platform`, `schoolId = null`, `action = system_admin_create`, `meta.bootstrap = true`).
- It prints a one-time set-password link (a password-reset link, valid for 1 hour). Open it to
  choose a password, then sign in. You land on `/system`.

Further system administrators are invited by an existing one at `/system/admins`. Nobody can revoke
their own access, so the platform always keeps at least one.

The dev seed's `platform@fictional.test` is created directly by `pnpm db:seed`, for local
development only. It doesn't go through this script, and the seed never runs against the test or
production database.

### Privileged recovery

If every system administrator is lost (for example, the last one leaves without inviting a
successor), the bootstrap script will still refuse, because a flagged user exists. Recovery is a
deliberate manual database operation, not an app feature:

1. Two people agree it is needed and record why (ticket or written note).
2. Take a backup first: `pnpm db:backup`.
3. On the database, revoke the departed account's flag, then confirm none remain:
   `UPDATE "User" SET "isSystemAdmin" = false WHERE email = '<departed admin>';`
   `SELECT count(*) FROM "User" WHERE "isSystemAdmin";` → `0`
4. Insert one platform audit row recording the recovery (`scope = 'platform'`, `schoolId` null,
   `action = 'system_admin_recovery'`, with the reason and both people in `meta`).
5. Run `pnpm system:add-admin <new email>`, which writes its own audited `system_admin_create` row.

Nothing else in the app can grant the flag, so this path stays visible in the audit log.

## Brand assets

The app's mark is currently the **MSP vendor logo** (alt text "MSP"). A dedicated School Performance
Hub logo is planned before wider rollout.

| File                                                      | Use                                                    |
| --------------------------------------------------------- | ------------------------------------------------------ |
| `public/brand/source/MSP_School_Performance_Hub_Logo.pdf` | Original as supplied (do not edit)                     |
| `public/brand/source/msp-logo-426.png`                    | Its 426×426 raster, extracted losslessly (RGB)         |
| `public/brand/logo-header.png`                            | Header logo, 64 px file shown at 32 px                 |
| `public/brand/logo-login.png`                             | Sign-in logo, 112 px file shown at 56 px               |
| `public/brand/icon-192.png`, `icon-512.png`               | Web-app manifest icons (512 is upscaled from 426)      |
| `src/app/icon.png`, `src/app/apple-icon.png`              | Browser tab icon (32 px) and Apple touch icon (180 px) |

Every exported file is RGBA: the logo inset 10% on a rounded (20% radius) `#18181B` tile, because the
logo's white "S" disappears on light backgrounds. There is no `.ico` file. Next.js generates the
icon `<link>` tags from `src/app/icon.png` and `apple-icon.png`.

**To replace the logo:** put the new original in `public/brand/source/`, then re-export the same
file names and sizes as RGBA PNGs (for example with `sharp`, which Next already installs). Don't
upscale beyond the source except for the 512 px icon.

**Colours** are defined once, as OKLCH tokens in `src/app/globals.css` (`:root`), with each
token's hex source and WCAG ratio in a comment. Components use the Tailwind names (`bg-primary`,
`text-link`, `bg-success-soft`, …), never raw colours. The theme is light only.

- Primary: brand purple `#7B5CE8`, with white text (4.63:1).
- Links: the logo's purple `#7B4BDF` (5.14:1 on the background).
- Brand magenta `#C63DD9`: underlines, borders and badge tints only. White text on it is 4.14:1,
  which fails AA, so it is never a filled button.
- Success, warning and info are deliberately not brand-tinted. Red, amber and green status
  indicators use them, always with a text label.

## Scripts

| Script                         | What it does                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `pnpm verify:all`              | **Merge gate:** `pnpm verify` then `pnpm test:e2e`                             |
| `pnpm verify`                  | Prisma validate, lint, format check, type-check, unit/integration tests, build |
| `pnpm dev`                     | Run the app locally                                                            |
| `pnpm lint`                    | ESLint (includes the "no direct Prisma outside `src/server/db/`" rule)         |
| `pnpm typecheck`               | TypeScript, strict                                                             |
| `pnpm test`                    | Vitest unit + integration tests (needs `pnpm db:up`; uses database `sph_test`) |
| `pnpm test:e2e`                | Playwright end-to-end tests (production build, phone viewport; needs `db:up`)  |
| `pnpm bootstrap:school`        | Create a fictional school and its first School Admin                           |
| `pnpm system:add-admin`        | Create the **first** system administrator (refuses if one exists)              |
| `pnpm notify:dispatch`         | Send due emails (notices, meetings, messages held until office hours)          |
| `pnpm format` / `format:check` | Prettier                                                                       |
| `pnpm db:up` / `db:down`       | Start / stop local Postgres and Mailpit                                        |
| `pnpm db:migrate`              | Create and apply a new migration (dev)                                         |
| `pnpm db:deploy`               | Apply existing migrations                                                      |
| `pnpm db:status`               | Check migration status                                                         |
| `pnpm db:backup`               | `pg_dump` to `backups/` (run before every merge to `main`)                     |
| `pnpm db:seed`                 | Add the fictional seed school to the dev database (idempotent)                 |
| `pnpm db:studio`               | Browse the database                                                            |

## Deployment / Hosting

Not deployed yet; the pilot host is planned on AWS Cape Town (`af-south-1`). Full checklist in
[docs/architecture.md](docs/architecture.md#deployment--hosting). The one thing not to forget:

> **Schedule `pnpm notify:dispatch` every 5 minutes (at least Monday to Friday).** It emails
> parents and staff about messages held outside office hours once office hours open. Without it,
> held messages still appear in the app at 08:00, but nobody is emailed. It is safe to run as
> often as you like (each item is emailed once). On AWS: EventBridge Scheduler or a cron on the app
> host, e.g. `*/5 * * * 1-5`.

## Workflow

Fully local for now (no remote). `main` is always deployable. One branch per task (`feat/...`,
`fix/...`, `chore/...`). **Run `pnpm verify:all` before every merge** (it must pass) and take a
backup with `pnpm db:backup`.
Merge with `git merge --no-ff`. Commit messages use `feat:`, `fix:`, `chore:`. A release is tagged
every Friday.
