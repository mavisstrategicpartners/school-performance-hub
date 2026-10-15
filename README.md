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

`pnpm db:seed` adds **Fictional Seed High School** to the dev database (never the test database):
20 staff, 150 learners, 120 parents and a full 2027 Term 1 timetable. Safe to re-run. Every seeded
account uses the dev-only password **`Seed-Fictional-2027!`**:

| Role         | Sign in with                                                                              |
| ------------ | ----------------------------------------------------------------------------------------- |
| Principal    | `principal@fictional-seed.test`                                                           |
| School Admin | `admin@fictional-seed.test`                                                               |
| HODs         | `hod.sciences@fictional-seed.test`, `hod.languages@fictional-seed.test`                   |
| Teachers     | `teacher01@fictional-seed.test` … `teacher16@fictional-seed.test` (13–16 have no lessons) |
| Parents      | `parent001@fictional-seed.test` … `parent120@fictional-seed.test`                         |
| Learners     | username `fsh0001` … `fsh0150`                                                            |

## Scripts

| Script                         | What it does                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `pnpm verify:all`              | **Merge gate:** `pnpm verify` then `pnpm test:e2e`                             |
| `pnpm verify`                  | Prisma validate, lint, format check, type-check, unit/integration tests, build |
| `pnpm dev`                     | Run the app locally                                                            |
| `pnpm lint`                    | ESLint (includes the "no direct Prisma outside `src/server/db/`" rule)         |
| `pnpm typecheck`               | TypeScript, strict                                                             |
| `pnpm test`                    | Vitest unit + integration tests (needs `pnpm db:up`; uses database `sph_test`) |
| `pnpm test:e2e`                | Playwright end-to-end tests (production build, phone viewport)                 |
| `pnpm bootstrap:school`        | Create a fictional school and its first School Admin                           |
| `pnpm format` / `format:check` | Prettier                                                                       |
| `pnpm db:up` / `db:down`       | Start / stop local Postgres and Mailpit                                        |
| `pnpm db:migrate`              | Create and apply a new migration (dev)                                         |
| `pnpm db:deploy`               | Apply existing migrations                                                      |
| `pnpm db:status`               | Check migration status                                                         |
| `pnpm db:backup`               | `pg_dump` to `backups/` (run before every merge to `main`)                     |
| `pnpm db:seed`                 | Add the fictional seed school to the dev database (idempotent)                 |
| `pnpm db:studio`               | Browse the database                                                            |

## Workflow

Fully local for now (no remote). `main` is always deployable. One branch per task (`feat/...`,
`fix/...`, `chore/...`). **Run `pnpm verify:all` before every merge** (it must pass) and take a
backup with `pnpm db:backup`.
Merge with `git merge --no-ff`. Commit messages use `feat:`, `fix:`, `chore:`. A release is tagged
every Friday.
