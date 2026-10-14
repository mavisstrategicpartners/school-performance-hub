# School Performance Hub — MVP Development Plan

Oct 13, 2026 · Minathi Shezi

> Transcribed from `School Performance Hub — MVP Development Plan.pdf`. This is the working plan.
> Decisions made after the PDF are recorded in [governance-decisions.md](governance-decisions.md)
> and [architecture.md](architecture.md).
>
> **Change, 14 Oct 2026 (G-10):** development is fully local. There is no GitHub, Vercel or Neon for
> now; local Docker Postgres is the only database, and `pnpm verify` replaces CI as the merge gate.
> Week 1's "deploy to Vercel + Neon" item becomes "migration proven on local Postgres, tagged v0.1".

## Overview

The MVP is a working, pilot-ready web app built in 12 weeks (13 Oct 2026 to 15 Jan 2027), ready for a Term 1 2027 pilot. It proves one connected accountability loop from the brief: a lesson is scheduled, delivered or flagged, verified, and acted on, with leadership seeing the exceptions.

**In the MVP (brief section 10):**

- Identity and hierarchy: one school, users, classes, subjects, timetable, roles
- Curriculum tracker: weekly topics, teacher completion, HOD review, pace alerts
- Lesson verification: educator status, relief assignment, moderated missed-lesson reports
- Learner intervention: referral, owner, parent contact, closure
- Parent access: appointments, notices, linked-child communication
- Leadership dashboard: school-level exceptions, overdue actions, CSV export
- Governance: audit log, consent records, retention settings, basic security

**Out of the MVP (see the full-spec roadmap below):** fees and billing, admissions, transport, LTSM and asset tracking, facilities cases, district, provincial and school-group dashboards, SA-SAMS or any other live integration, native mobile apps, and AI features.

**Three rules that apply to every week:**

1. Fictional schools and learners only. No real learner or staff data until the POPIA impact assessment is signed off (brief section 9).
2. Every record carries a `schoolId`. Multi-tenancy is built in from day one, even though the pilot is one school.
3. A learner report never changes a staff record on its own. Only a verified HOD action can do that (brief section 5.2).

## Tech stack

Use TypeScript end to end in one Next.js app with PostgreSQL. A single app (frontend and backend together) is far easier for one developer to build, deploy and debug than separate services.

| Layer          | Choice                                          | Why this one                                                                                            |
| -------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Language       | TypeScript (strict mode)                        | One language for UI, API and database code; catches errors before runtime                               |
| Framework      | Next.js (App Router), latest stable             | Pages, API routes and server actions in one project; easy to make a PWA                                 |
| UI             | Tailwind CSS + shadcn/ui                        | Fast, accessible components; looks consistent without a designer                                        |
| Database       | PostgreSQL                                      | The data is relational (schools, classes, timetables, approvals) and needs strict per-school separation |
| ORM            | Prisma                                          | Typed queries, schema file as the single source of the data model, easy migrations                      |
| Validation     | Zod                                             | One schema validates forms in the browser and inputs on the server                                      |
| Auth           | Better Auth (organization + two-factor plugins) | Email/password login, schools as organizations, MFA for principal and admin roles                       |
| Email          | Resend                                          | Invites, password resets, notices and appointment confirmations                                         |
| File storage   | S3-compatible bucket (Cloudflare R2 or AWS S3)  | Lesson-plan uploads and evidence attachments; only add when a feature needs it                          |
| Offline / PWA  | Serwist (service worker) + IndexedDB queue      | Teachers can mark lessons offline and sync later (brief section 8)                                      |
| Charts         | Recharts                                        | Pacing and leadership dashboards                                                                        |
| Testing        | Vitest (unit) + Playwright (end-to-end)         | Test permissions and the key journeys automatically                                                     |
| Error tracking | Sentry (free tier)                              | See production errors before users report them                                                          |

**Hosting, in two stages:**

- **Weeks 1 to 11 (fictional data):** Vercel for the app and Neon for Postgres. Both have free tiers, deploy from GitHub on every push, and give a preview link per branch to show MSP.
- **Pilot (real data):** host in South Africa so learner data stays local, which makes the POPIA assessment simpler. The practical option is AWS Cape Town (af-south-1): the app in a Docker container on AWS App Runner or Lightsail, and Postgres on Amazon RDS. Decide this with MSP by week 10 so the move happens in week 11.

Because the app runs in Docker from week 1, moving hosts later is a config change, not a rewrite. Confirm costs with MSP before the pilot; free tiers will not cover a live school.

## Dev tools and VS Code setup

Install on day 1: Node.js (LTS), pnpm, Git, Docker Desktop (for local Postgres), and VS Code.

**VS Code extensions:** ESLint, Prettier, Prisma, Tailwind CSS IntelliSense, Error Lens, GitLens, Docker, REST Client or Thunder Client, Playwright Test, Pretty TypeScript Errors. Turn on _Format on Save_ and set Prettier as the default formatter.

**Other tools:**

- GitHub for the repo, with GitHub Projects as the task board (one card per task in the weekly plan).
- GitHub Actions to run lint, type-check and tests on every pull request.
- Prisma Studio (`pnpm db:studio`) to view and edit database rows in the browser.
- Figma (free) only if MSP wants screens signed off before they are built. Otherwise the working app with fictional data is the clickable prototype.
- draw.io (free, has a VS Code extension) for the role matrix and data-model diagrams.

**Git workflow:**

1. `main` is always deployable. Never commit straight to it.
2. One branch per task: `feat/lesson-completion`, `fix/hod-filter`.
3. Open a pull request, let CI pass, merge. Vercel gives each PR a preview link to share in the MSP daily meeting.
4. Write commit messages as `feat: ...`, `fix: ...`, `chore: ...` so the history reads like a changelog.
5. Tag a release at the end of each week (`v0.1`, `v0.2` and so on).

## Architecture and data model

One app, one database, with every school's data separated by a `schoolId` on every table and checked on every query. Access is decided by role plus relationship (a teacher sees _their_ classes, a parent sees _their_ linked children), not by role alone. See [architecture.md](architecture.md).

**Multi-tenancy and permissions:**

- All database access goes through a small data layer (`src/server/db/`) that always adds `where: { schoolId }` from the logged-in session. Pages never call Prisma directly.
- Permissions live in one file (`src/server/auth/permissions.ts`), for example `can(user, "verify", missedLessonReport)`. Write unit tests for this file first; it is the riskiest code in the app.
- MVP roles: Learner, Parent, Teacher, HOD, Principal/SMT, School Admin. Owner/board and district roles come after the MVP.
- Learner and parent accounts are created or invited by the school. There is no public sign-up.

**Core tables (Prisma models):**

| Area          | Models                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Identity      | School, User, Membership (user + school + role), Session                                                                      |
| Structure     | Grade, Class, Subject, Department, ClassSubject (class + subject + teacher), Term                                             |
| Timetable     | Period, TimetableSlot (class, subject, teacher, day, period)                                                                  |
| Curriculum    | CurriculumTopic (subject, grade, term, week), LessonRecord (slot, date, status, reason, recoveryDate)                         |
| Verification  | StaffStatus (present, leave, duty), ReliefAssignment, MissedLessonReport, ReportVerification (HOD decision, teacher response) |
| Learners      | LearnerProfile, GuardianLink (parent to learner)                                                                              |
| Intervention  | Referral (learner, reason, risk level, owner, due date, status), InterventionAction, ParentContact                            |
| Parent access | ConsultationSlot, Appointment, Notice, NoticeAcknowledgement, Message                                                         |
| Governance    | AuditLog (who, what, when, before/after), ConsentRecord, RetentionSetting                                                     |

Add later models (fees, LTSM, facilities) only when those modules start.

**Folder structure:**

```text
school-performance-hub/
  prisma/            schema.prisma, migrations, seed.ts (fictional school)
  src/
    app/             Next.js routes, grouped by role: (teacher), (hod), (principal), (parent), (learner), (admin)
    components/      shared UI (shadcn/ui lives in components/ui)
    server/
      auth/          Better Auth config, permissions.ts
      db/            tenant-scoped data access
      services/      business rules: pacing, relief, risk, escalation
      audit.ts       one function every write calls
    lib/             Zod schemas, date helpers, constants
  tests/             unit/ and e2e/
  docker-compose.yml local Postgres
```

Write the audit function in week 3 and call it from every create, update and approval. Retro-fitting audit logs later is painful.

## Weekly plan and deadlines

Twelve build weeks, each ending on a Friday deadline with a demo-able release. Weeks 1 to 5 build the foundation and curriculum tracker (the prototype checkpoint); weeks 6 to 10 build the remaining MVP modules; weeks 11 and 12 harden it for the pilot. Holiday break: 21 Dec 2026 to 1 Jan 2027.

### Week 1: Foundations — Oct 16, 2026 · v0.1, a deployed login page

- [ ] Draft the role-and-permission matrix for the 6 MVP roles (brief section 14) and send it to MSP
- [ ] Write `schema.prisma` for Identity and Structure models
- [ ] Create the GitHub repo, Next.js + TypeScript + Tailwind + shadcn/ui scaffold
- [ ] Local Postgres in Docker, Prisma connected, first migration
- [ ] ESLint, Prettier and GitHub Actions CI (lint + type-check)
- [ ] Deploy to Vercel + Neon so `main` has a live URL

### Week 2: Identity and school setup — Oct 23, 2026 · v0.2, an admin can set up a school

- [ ] Better Auth: login, logout, password reset email (Resend)
- [ ] School (tenant), Membership and role on session
- [ ] `permissions.ts` with unit tests for every role
- [ ] Admin screens: invite users, create grades, classes, subjects, departments
- [ ] Tenant-scoped data layer; a test proving School A cannot read School B

### Week 3: Timetable, seed data and audit — Oct 30, 2026 · v0.3, a fictional school with a full timetable

- [ ] Terms, periods and timetable slots (class, subject, teacher, day, period)
- [ ] Timetable view per teacher and per class (mobile-first)
- [ ] `seed.ts`: one fictional school, about 20 staff, 6 classes, 150 learners, parents
- [ ] `audit.ts` and the AuditLog table, called from every write so far
- [ ] Role-based home page that routes each role to its own dashboard

### Week 4: Curriculum tracker (teacher side) — Nov 6, 2026 · v0.4, teachers mark lessons

- [ ] Curriculum topics per subject, grade, term and week (admin entry + CSV import)
- [ ] "Today's lessons" screen built from the timetable
- [ ] Mark a lesson done in under one minute; if not done, pick a reason and recovery date
- [ ] Teacher's own pacing view: topics done vs expected this week

### Week 5: HOD pacing dashboard and prototype review — Nov 13, 2026 · v0.5, the prototype checkpoint

- [ ] HOD red/amber/green pacing dashboard per teacher and subject
- [ ] Pace alert rule: e.g. amber at 1 week behind, red at 2 (confirm thresholds with MSP)
- [ ] HOD comment and acknowledgement on a teacher's pacing
- [ ] **Demo to MSP** with the fictional school; collect feedback and confirm the MVP scope before building further

### Week 6: Educator status and relief — Nov 20, 2026 · v0.6, uncovered classes are detected

- [ ] Staff status per day: present, approved leave, duty
- [ ] Detect timetable slots whose teacher is unavailable and has no relief
- [ ] Assign relief (manual, with suggested free teachers) and notify the relief teacher
- [ ] Principal view: today's uncovered classes

### Week 7: Missed-lesson reports and verification — Nov 27, 2026 · v0.7, the verification loop works

- [ ] Learner submits a neutral "scheduled lesson did not take place" report for a slot
- [ ] One report per learner per slot, rate limit per day, duplicates grouped
- [ ] HOD verification queue; teacher right of response before a decision
- [ ] Only a verified decision updates the lesson record; full audit trail
- [ ] Pattern flag after repeated verified reports (no automatic discipline)

### Week 8: Learner early warning and intervention — Dec 4, 2026 · v0.8, referrals run to closure

- [ ] Simple risk indicators: attendance and missed work (marks import can come later)
- [ ] Green/amber/red learner list with visible reasons, for authorised staff only
- [ ] Referral: owner, due date, actions, evidence notes, parent contact log, outcome
- [ ] Escalate to the principal when a referral is overdue

### Week 9: Parent access — Dec 11, 2026 · v0.9, parents can book and receive notices

- [ ] Parent sees only linked children (GuardianLink); test this permission
- [ ] Teacher consultation slots; parent books with a reason category; confirm and reschedule
- [ ] School notices with read acknowledgement; digital consent recorded as ConsentRecord
- [ ] Bounded messaging: office hours, routed to the right staff member
- [ ] Email notifications for bookings and notices

### Week 10: Leadership dashboard — Dec 18, 2026 · v0.10, feature-complete MVP

- [ ] Principal dashboard: pacing, uncovered classes, open verifications, overdue referrals, appointments
- [ ] Weekly trend charts (Recharts)
- [ ] CSV export of each exception list (logged in the audit log)
- [ ] Agree the pilot hosting decision and budget with MSP

**Holiday break: 21 Dec 2026 to 1 Jan 2027.** No new features; optional bug fixes only.

### Week 11: Governance, security and offline — Jan 8, 2027 · v0.11, security-ready build

- [ ] MFA for Principal, HOD and Admin roles
- [ ] Retention settings and an admin audit-log viewer
- [ ] PWA install + offline lesson marking that syncs when back online
- [ ] Rate limiting, secure headers, dependency audit, daily database backups
- [ ] Move to the pilot host (AWS Cape Town or as agreed) with a staging and production environment

### Week 12: Testing and pilot readiness — Jan 15, 2027 · v1.0, pilot candidate

- [ ] Playwright tests for the five journeys: teacher, HOD, principal, parent, learner
- [ ] CSV import of a real school's structure (only after POPIA sign-off)
- [ ] Test on a low-cost Android phone on mobile data
- [ ] Bug bash with MSP; fix all blockers
- [ ] Short user guides per role and a pilot-readiness checklist for sign-off

**Prepare in week 12 so new people can start fast:**

- [ ] A README with one-command local setup (Docker + seed data)
- [ ] A short architecture note: tenancy, permissions, audit log and folder structure
- [ ] Contribution rules: branch names, PR template, definition of done
- [ ] A list of small "good first tasks" for new developers

## After the MVP: full-spec roadmap

Six stages, roughly February to November 2027. Each stage has an exit gate that must be met before the next starts. Dates are approximate and shift with pilot feedback and hiring.

| Stage                                    | Target       | What gets built (missing from the MVP)                                                                                                                                                                                                                                                                                                                                                                | Exit gate                                                                                               |
| ---------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1. Controlled pilot                      | Feb–Mar 2027 | No big new features. Run v1.0 in a small group of authorised schools, track the pilot measures (brief section 12) weekly, fix bugs, support users                                                                                                                                                                                                                                                     | Evidence of adoption, time saved and faster interventions; MSP approves moving on                       |
| 2. Complete the core modules             | Apr–May 2027 | Lesson-plan upload, moderation, feedback, approval and version history. Assessment schedules, marks-submission deadlines and topic-level performance. Automated relief allocation. Full learner portal (timetable, assessments, resources, support requests, bullying, safety and facilities reports, age-appropriate views). Full parent portal (progress and attendance updates, document delivery) | All five journeys from the brief work end to end in the pilot schools                                   |
| 3. School operations and compliance      | Jun–Jul 2027 | LTSM, textbook, device and asset issue-and-return tracking. Facilities, safety and maintenance cases. School improvement plans. Recurring reports, deadline reminders, exception dashboards. Public-school compliance submissions (LTSM, NSNP, infrastructure)                                                                                                                                        | Operations modules used by at least one pilot school; recurring reports replace manual submissions      |
| 4. Private-school configuration          | Aug–Sep 2027 | School-type setting. Cambridge, IEB and school-defined curricula. Admissions and enrolment, fees, billing and debtor follow-up, transport and extracurricular activities. MSP subscription billing                                                                                                                                                                                                    | A private school can be fully configured without code changes                                           |
| 5. Multi-school and leadership reporting | Sep–Oct 2027 | Owner, board, campus and school-group views. Circuit and district exception views. Provincial and national aggregated views with no identifiable learner detail. Delegated administration. System-admin support access with logged authorisation                                                                                                                                                      | Strict data separation proven across schools, groups and jurisdictions in testing and a security review |
| 6. Integrations and scale                | Oct–Nov 2027 | Configurable API connectors and CSV import/export per data category. Sync history, error and rejected-record logs. SA-SAMS or departmental connections only once formally approved. Full offline support, accessibility audit, POPIA correction, export and deletion workflows, performance and cost tuning                                                                                           | Commercial and operational readiness for wider rollout (brief section 11)                               |

**Rules for every stage after the MVP:**

- Any new feature that uses real learner or staff data needs its own check against the POPIA assessment before release.
- Do not claim an integration exists until it is approved and tested (brief section 7).
- Each stage keeps the same weekly rhythm: weekly deadlines, a Friday release and a demo to MSP.
- Before each stage starts, break it into weekly tasks and confirm the order with MSP. Pilot feedback may move private-school modules earlier if the first paying customer is a private school.

### Team by stage

| Stage                           | Team                                         | Who is added and why                                                                                    |
| ------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| MVP (Oct 2026–Jan 2027)         | Minathi (solo) + MSP senior reviewing weekly | No one added; scope is sized for one developer                                                          |
| 1. Controlled pilot             | Minathi + 1                                  | Support and QA person, so development is not stalled by support                                         |
| 2. Complete the core modules    | Minathi + 3                                  | Second full-stack TypeScript/Next.js developer; part-time UI/UX designer for learner and parent portals |
| 3. Operations and compliance    | Minathi + 4                                  | Business analyst to map school forms and compliance submissions                                         |
| 4. Private-school configuration | Minathi + 5                                  | Developer with payments and billing experience                                                          |
| 5. Multi-school reporting       | Minathi + 5, plus outside help               | External security review of data separation; part-time DevOps                                           |
| 6. Integrations and scale       | Minathi + 6                                  | Integrations developer; MSP's information officer for POPIA sign-offs                                   |

Minathi's role as the team grows: lead developer, owner of the architecture and data model, and reviewer of every pull request.

## Working routine, risks and questions for MSP

Work in small daily slices and demo every Friday; a feature is only done when it is deployed, tested and permission-checked.

**Weekly rhythm:**

- **Monday:** move the week's tasks into _In progress_ on GitHub Projects; break any task bigger than a day into smaller cards.
- **Daily:** at the MSP daily meeting, report yesterday, today and blockers.
- **Friday:** tag the release, share the preview link, note what slipped and move it to next week.

**Definition of done (every task):**

- [ ] Works on a phone-sized screen
- [ ] Only the right roles can see or change it, and there is a test for that
- [ ] Writes are recorded in the audit log
- [ ] Lint, type-check and tests pass in CI
- [ ] Deployed to the preview or live URL

**Risks and fallbacks:**

| Risk                                                        | Fallback                                                                   |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| A week's scope does not fit                                 | Push the least critical task to the next week; never skip permission tests |
| Scope creep from the full spec (fees, LTSM, district views) | Log it as "after MVP" in a separate GitHub column                          |
| POPIA sign-off is late                                      | Keep piloting with fictional data; do not import real learners             |
| Offline sync is harder than planned                         | Ship offline for lesson marking only; everything else stays online         |
| Pilot hosting cost not approved                             | Stay on Vercel + Neon for a fictional-data demo pilot until approved       |

**Questions to ask MSP in week 1:**

- [ ] When can hiring or onboarding for the pilot and stage 2 start, and who approves it?
- [ ] Who signs off the role matrix, the week 5 prototype and the pilot readiness?
- [ ] Is the first pilot school public or private? _(Answered: public, CAPS, Grades 8–12.)_
- [ ] What hosting budget is available for the pilot?
- [ ] Who owns the POPIA impact assessment, and when is it due? _(Answered: MSP information officer, due week 10.)_
- [ ] Which email domain should notifications come from?
