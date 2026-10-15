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

## Scripts

| Script                         | What it does                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `pnpm verify`                  | **Merge gate:** Prisma validate, lint, format check, type-check, tests, build  |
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
| `pnpm db:studio`               | Browse the database                                                            |

## Workflow

Fully local for now (no remote). `main` is always deployable. One branch per task (`feat/...`,
`fix/...`, `chore/...`). Before merging: `pnpm verify` and `pnpm test:e2e` must pass and
`pnpm db:backup` must run.
Merge with `git merge --no-ff`. Commit messages use `feat:`, `fix:`, `chore:`. A release is tagged
every Friday.
