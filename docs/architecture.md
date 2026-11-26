# Architecture

Short reference for anyone working on the codebase. The plan is in [mvp-plan.md](mvp-plan.md);
safeguarding and POPIA decisions are in [governance-decisions.md](governance-decisions.md).

## Shape

One Next.js app (App Router, TypeScript strict) and one PostgreSQL database, accessed through
Prisma 7 with the `pg` driver adapter. No separate services.

```text
prisma/              schema.prisma, migrations/, seed.ts (week 3)
scripts/             bootstrap-school.mts (fictional school + first admin), db-backup.mjs
src/
  app/(auth)/        login, logout, forgot-password, reset-password, accept-invite/[token], select-school
  app/(admin)/admin/ School Admin screens: people, structure, teaching, audit log
  app/api/auth/      Better Auth HTTP handler (allowlisted endpoints only)
  proxy.ts           optimistic "has a session cookie" redirect; not a security boundary
  components/        shared UI; shadcn/ui in components/ui
  generated/prisma   Prisma client output (generated, not committed)
  server/
    auth/            Better Auth config, session helper, flows, permissions.ts, guards
    db/              tenant-scoped data access; client.ts is the only raw Prisma client
    email/           sendEmail: Mailpit (SMTP) locally, Resend when RESEND_API_KEY is set
    services/        pacing, relief, risk, escalation              (weeks 4–8)
    audit.ts         one function every write calls
  lib/               roles, Zod input schemas, utils
tests/unit, tests/integration (Vitest, real Postgres), tests/e2e (Playwright)
docker-compose.yml   local Postgres + Mailpit
```

## Request flow

1. A page or server action calls `getSessionContext()` (`src/server/auth/session.ts`), which
   returns `{ user, activeSchoolId, role, membershipId }`. Nothing else reads Better Auth directly
   (ESLint enforces this for `src/app`, `src/components` and `src/lib`).
2. It calls a function in `src/server/db/<aggregate>.ts`, always passing the session.
3. That function calls `tenant(session)` → `requireActiveSchool()` (throws `ACTIVE_SCHOOL_REQUIRED`
   if no school is active), then `authorize(session, action, resource)` → `can()`.
4. Writes run in one `prisma.$transaction` that also calls `audit(..., tx)`, so the audit row
   commits or rolls back with the write.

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
  `src/server/db/`, which injects `where: { schoolId }` from the session. Callers cannot pass a
  school id. An ESLint rule (`no-restricted-imports` in `eslint.config.mjs`) fails the build if
  anything outside `src/server/db/` imports the Prisma client. Cross-tenant tests cover 10
  aggregates (`tests/integration/data-layer.test.ts`).
- **Explicit pre-tenant exceptions** (no active school yet): resolving the session's membership,
  listing the signed-in user's own schools, reading an invitation by its emailed token, accepting
  it, and bootstrapping a school. Each takes its school from the record, never from user input.
- **Archive, don't delete.** School-owned rows use `archivedAt`; foreign keys use
  `onDelete: Restrict` so history and the audit trail can't be removed by accident.

## Permissions

- Access = role **plus relationship**, never role alone. A teacher sees their own classes
  (via `ClassSubject.teacherMembershipId`), an HOD their department (`Department.hodMembershipId`),
  a parent their linked children (`GuardianLink`, week 3).
- One membership per person per school. An HOD or Principal who also teaches gets teacher rights
  through their `ClassSubject` assignments, not a second role.
- All rules live in `src/server/auth/permissions.ts` as `can(actor, action, resource)`: same school
  first, then role plus relationship, deny by default. 177 table-driven tests cover all six roles.
  The approved matrix is [role-permission-matrix.md](role-permission-matrix.md).
- `src/server/db/actor.ts` builds the actor (departments headed, classes taught) and `authorize()`
  throws `FORBIDDEN` when `can()` says no. Every data-layer function authorizes itself; pages and
  actions do not have to remember to.
- **Role matrix v1.0 is authoritative for school-scoped permissions.** Platform-level permissions
  live in the same `can()` under resource = `school` | `platform_audit` | `system_admin` |
  `integration` | `support_access`.
- **School Admin has no performance-read access anywhere in the app** (G-19): no lesson records,
  pacing or learner performance data. It manages curriculum topics as a setup write only.
- Roles are exactly the `Role` enum values (`learner`, `parent`, `teacher`, `hod`, `principal`,
  `admin`); "Teacher", "School Admin" etc. are display labels (`src/lib/roles.ts`). Better Auth's
  default `member` / `owner` roles are never used (G-13).

## Authentication (Better Auth 1.7.7)

- Plugins: email/password, `username` (learners), `organization` (School = organization,
  Membership = member). Two-factor is stubbed (`src/server/auth/two-factor.ts`), not registered.
- **No public sign-up, enforced twice.** A `databaseHooks.user.create.before` hook refuses every
  user creation outside `withUserCreationAllowed()`, which only invitation acceptance and the
  bootstrap script use. And only an allowlist of Better Auth endpoints is reachable over HTTP
  (`/api/auth/*`): sign-in, sign-out, get-session, password reset. Everything else returns 404.
- Better Auth's organization roles grant nothing; all school changes go through the data layer.
- Invitations are created by the data layer (one audited write) and accepted by token at
  `/accept-invite/[token]`; the token is single-use and expires after 7 days.

## Audit log

`src/server/audit.ts` records who, what, when, and before/after (credentials redacted) for every
create, update, approval and export, inside the same transaction as the write. Tests prove exactly
one correct row for each of 24 write paths (`tests/integration/audit.test.ts`). Rows are read only
through `listAuditLog`, which is tenant-scoped and limited to Principal and School Admin.

Actors: the session user; a signed-in user before they have an active school (accepting an
invitation, switching school); or `system` (bootstrap). Session sign-in/sign-out and password
resets are user-global auth events and are not written to a school's audit log.

## Timetable (week 3)

- `TimetablePeriod` is the school's bell schedule (non-teaching periods such as breaks can't hold
  lessons). `TimetableSlot` is one weekly lesson: term, day (Monday–Friday), period, class,
  subject and teacher. Every link is a composite same-school foreign key with `onDelete: Restrict`.
- The database rejects double-booking: unique `(schoolId, termId, day, periodId, classId)` and
  `(schoolId, termId, day, periodId, teacherMembershipId)`. `createSlot`/`updateSlot` check the
  same first to give a clear message, and also require the subject to be assigned to the class
  (`ClassSubject`) and the teacher to be a teaching member of the school.
- Reads (G-16): `getTimetableForClass` and `getTimetableForTeacher` are read-all for staff;
  learners see their own class, parents a linked child's class, and neither sees a teacher's week.
- **Week 6 dependency (relief):** detecting uncovered lessons and suggesting free teachers reads
  every teacher's slots for a day. That relies on staff read-all (G-16) and on the teacher
  double-booking constraint (a "free" teacher is one with no slot in that period). Changing
  either needs a relief redesign.
- **Later work:** day-cycle timetables (6- or 7-day cycles used by some schools) instead of a
  Monday–Friday week. Today `day` is a `Weekday` enum; a cycle would add a cycle-day field and a
  calendar mapping, not change existing rows.

## Learners and guardians (week 3)

- `LearnerProfile` places a learner in one class; its optional `membershipId` links the learner's
  username login (G-03, G-09). `GuardianLink` connects a parent membership to a learner.
- `loadActor` now resolves relationships for `can()`: a learner's own profile and class; a
  parent's linked children, their classes and the staff who teach them.
- School Admin creates learners and links guardians. Admin and Principal see the roster; teachers
  and HODs see only classes they or their department teach; parents and learners get no lists.

## Curriculum tracker (week 4)

- `CurriculumTopic`: a topic for a subject and grade, planned for a 1-based week of a term.
  `LessonRecord`: one timetable slot on one date, `done` (optionally with the topic covered) or
  `not_done` with a G-20 reason and a recovery date. Unique per `(schoolId, slotId, date)`; a
  CHECK constraint enforces the done / not-done shape and recovery after the lesson date.
- "Today" is the school's calendar date in `School.timezone` (`src/lib/dates.ts`), never the
  server's. Teachers mark only today's lessons; marking again the same day replaces the record
  and is audited as `lessonRecord.update` with before/after.
- Term weeks run Monday to Sunday; week 1 is the week the term starts in, even mid-week.
- Screens: `/teacher/today` for anyone who teaches; `/teacher` (the Teacher's home) shows the same.
  The topic picker lists every uncovered topic of the term in plan order (a class may be ahead).
- **Topic entry:** `/admin/curriculum` (every subject) and `/hod/curriculum` (own departments'
  subjects), via `src/server/db/curriculumTopic.ts`. Topics are unique per term, subject, grade
  and title; they are archived, never deleted. Audited as `curriculumTopic.create` / `.archive`.
- **Pacing** (`/teacher/pacing`, own classes only; never the School Admin, G-19): per class and
  subject, distinct topics done vs topics planned. Rule in `src/server/services/pacing.ts`:
  Behind if fewer done than planned for the weeks before this one, Ahead if more than planned up
  to and including this week, otherwise On pace. A topic counts as done for the class whoever
  taught the lesson.
- **Not yet built:** CSV import of topics.

## HOD pacing dashboard (week 5)

- **Weeks behind:** the number of finished weeks (before this one) whose cumulative plan is more
  than the class has done. It is 0 exactly when the pace is not Behind. `weeksBehind()` and
  `alertOf()` live in `src/server/services/pacing.ts`.
- **Alert rule (provisional, pending MSP):** amber at 1 week behind, red at 2 or more, green
  otherwise. The thresholds are `ALERT_THRESHOLDS` in that file and nowhere else.
- **Screens:** `/hod/pacing` (own departments; can(): `dashboard.read`) and `/principal/pacing`
  (every department, with a department filter), red first. Each row opens a detail page
  (`/hod/pacing/[id]`, `/principal/pacing/[id]`, and `/teacher/pacing/[id]` for the teacher)
  with the term plan, lessons not done and the comment thread. The School Admin is refused
  (G-19).
- **`PacingNote`:** append-only notes on one `ClassSubject` in a term, stamped with the term week.
  `comment` and `acknowledgement` (body optional; a CHECK constraint enforces the body rule) need
  `pacing.approve`: the HOD of the department or the Principal, never on their own classes.
  `response` needs `pacing.respond` (the class's own teacher, matrix "Respond (own)") and only
  after a comment or acknowledgement exists that term. Audited as `pacing.comment`,
  `pacing.acknowledge` and `pacing.respond`. An alert counts as acknowledged for the week the
  acknowledgement was written in.
- **Seed:** one demo thread (HOD comment, teacher response) on Mathematics 10A, written only into a
  school with no notes yet.

## Educator status and relief (week 6)

- **`StaffStatus`:** one row per staff member per school day (`present`, `approved_leave`,
  `duty`), recorded by the Admin office or the Principal (G-02), today only. No row means
  present: the office records exceptions. Recording again replaces it (`staffStatus.update`).
- **Uncovered lessons:** today's timetabled lessons whose teacher is on approved leave or duty
  and have no relief. `lessonsNeedingCover()` in `src/server/services/relief.ts`.
- **Suggested free teachers** (`suggestFreeTeachers()`, same file, unit-tested): role Teacher only
  (the matrix gives only Teachers "assigned relief slots"), not the lesson's own teacher, present,
  no lesson of their own and no relief already in that period. Ranked same subject, then same
  department, then anyone; then fewest reliefs today, fewest lessons today, name.
- **`ReliefAssignment`, two steps (role matrix v1.0, kept as signed):** the HOD (own department)
  or the Principal assigns, as `pending`; the Admin confirms or declines (`relief.approve`) and
  never initiates. A declined assignment is deleted; its audit row keeps it. Audited as
  `relief.assign`, `relief.confirm`, `relief.decline`. `assignRelief` re-checks the suggestion
  inside the transaction; the database refuses a second relief for a lesson and a relief teacher
  in two places in one period (unique on `(schoolId, date, periodId, reliefMembershipId)`, which
  is why `periodId` is copied onto the row). CHECK constraints: confirmed rows carry who and when,
  and the relief teacher is never the absent teacher.
- **Relief teacher:** a confirmed relief puts the lesson on their "Today's lessons" (marked
  "Relief for …"), and `markLesson` lets them mark it (`lessonRecord.update` with
  `reliefMembershipId`). Pacing already counts the class whoever taught it.
- **Screens:** `/principal/relief` (whole school: status, assign), `/hod/relief` (own departments:
  assign), `/admin/relief` (whole school: status, confirm / decline).
- **Not yet built:** email notification to the relief teacher (they see it on their day once
  confirmed); recording status ahead of time (leave booked for next week); a teacher on leave
  after being assigned as relief is not re-flagged; cancelling a confirmed relief.

## Missed-lesson reports and verification (week 7)

- **`MissedLessonReport`:** a learner's neutral "this scheduled lesson did not take place" for one
  of their own class's lessons today, once its period has started (school time). No free text.
  One per learner per lesson (unique per case); at most `REPORTS_PER_DAY` (3) per learner per day.
- **`MissedLessonCase` groups the duplicates:** one per lesson (slot + date). The first report opens
  it; later reports join it. `teacherMembershipId` is whoever was responsible that day: the
  confirmed relief teacher, else the slot's teacher.
- **Who sees what (G-01, role matrix v1.0):** the learner sees their own reports' status only
  ("Under review" / "Reviewed", never the outcome). The teacher sees cases about their own lessons
  with the count and slot only; reporters are not even loaded (`getMyCases`). An HOD or Principal
  who teaches sees their own cases the same way, never in their queue. The HOD (own departments)
  and Principal (whole school) see names in the queue (`getVerificationQueue`).
- **Right of response:** the teacher responds once, while the case is open. A decision waits until
  they respond or `RESPONSE_WINDOW_HOURS` (48) pass since the case opened.
- **Decision (`missedLessonReport.verify`):** HOD of the subject's department, or the Principal;
  never about their own lesson (also a CHECK constraint). **Upheld** sets the lesson record to
  `not_done` (reason `other`, note "Verified missed-lesson report", a recovery date the decider
  chooses, recorded by the decider), creating it if the teacher never marked the lesson, unless it
  is already `not_done`. **Dismissed** leaves the record as it was. Audited together as
  `lessonRecord.create|update` (with `meta.missedLessonCaseId`) and `missedLessonCase.uphold|dismiss`.
- **Standing rule 3:** once a lesson has a case, `markLesson` refuses to change a record the teacher
  already made, so only an upheld decision changes it. A first mark is still allowed.
- **Pattern flags** (`patternFlags()`, `src/server/services/verification.ts`): a teacher with
  `PATTERN_RULE` (3) upheld cases dated within 28 days is listed for review. A flag is computed,
  not stored, and changes nothing on its own (no automatic discipline).
- **Screens:** `/learner` (today's lessons with "Report", and my reports), `/teacher/reports`
  (Teacher, HOD, Principal: own lessons, respond), `/hod/verification`, `/principal/verification`.
  The Admin has no access (G-19); support mode can't read reports.
- **Provisional numbers for MSP:** 3 reports a day, a 48-hour response window, 3 upheld in 28 days.
  All in `src/server/services/verification.ts`.
- **Not yet built:** notifying the teacher or HOD (they see it on their next visit); reporting an
  earlier day's lesson; appeals or reopening a decided case.

## Learner early warning and intervention (week 8)

- **Indicators:** `AttendanceRecord` (one mark per learner per day: present, absent, late) and
  `MissedWork` (one piece of work a learner didn't hand in, for one class-subject, resolvable).
  Marks import comes later.
- **Who records them** isn't in the signed matrix. Provisionally: anyone who teaches the class
  takes its register (`can()`: `attendance`), and only the subject's teacher logs or resolves its
  missed work (`missedWork`). Retaking a register replaces the marks; only new or changed marks are
  audited (`attendance.create|update`). Missed work can't be logged before it was due.
- **Risk rule** (`riskOf()`, `src/server/services/risk.ts`): over the last `RISK_WINDOW_DAYS` (28)
  days, attendance (present + late over days recorded, judged from 5 recorded days) below 90% is
  amber and below 80% red; 2 unresolved pieces of missed work due in the window are amber, 4 red.
  The learner's level is the worst indicator, and each flagged indicator is a visible reason.
  Computed on read, not stored.
- **Who sees the list (role matrix v1.0 "View learner risk list"):** a Teacher their own classes,
  an HOD the classes their department teaches, the Principal everyone. Never the Admin (G-19),
  learners or parents; support mode can't read it.
- **Referrals** (`Referral`, append-only `ReferralEntry`): a reason, an owner (Teacher, HOD or
  Principal), a due date after today, a log of actions, evidence notes and parent contacts, and an
  outcome on closing (a CHECK constraint ties `closed` to an outcome, closer and time). Create:
  Teacher for their own learners, HOD for their department's, Principal anyone. Act and close: the
  owner or the Principal. Read: the owner, an HOD whose department teaches the learner, the
  Principal; so a Teacher who hands a referral to someone else stops seeing it. Audited as
  `referral.create|close` and `referralEntry.create`.
- **Escalation:** an open referral past its due date is overdue. It shows first, in red, on every
  list that includes it; the Principal sees all of them ("escalated to you"). No email yet.
- **Screens:** `/teacher/attendance` (today's register), `/teacher/learners` (the list, by class),
  `/teacher/learners/[id]` (reasons, attendance, missed work, referrals), `/teacher/referrals` and
  `/teacher/referrals/[id]`. For Teachers, HODs and the Principal.
- **Provisional for MSP:** the thresholds above, and who records attendance and missed work.
- **Not yet built:** parents seeing outcomes (week 9), notifications, registers for past days,
  marks as an indicator.
- **Demo data is relative to the seed run (fixed in week 9):** the seed writes registers for the
  weekdays of the 14 days up to yesterday (school time) and missed work across the risk window, so
  the list shows red, amber and green whenever the seed last ran. Patterns are by date, so re-running
  `pnpm db:seed` before a demo only adds the new days. It no longer expires with
  `DEMO_HISTORY_THROUGH`.

## Parent portal (week 9)

- **Schema** (migration `20261105090000_parent_portal`): `Notice` + `NoticeAcknowledgement`,
  `ConsentRequest` + append-only `ConsentRecord`, `ConsultationSlot`, `Appointment`,
  `Conversation` + append-only `Message`, and `School.officeHoursStart/End` (default 08:00–16:00).
  Hand-written: one live appointment per slot (partial unique index), and CHECKs on slot times,
  office hours, withdrawn notices, closed requests, closed conversations and
  `Message.deliverAt >= sentAt`.
- **Notices** (`src/server/db/notice.ts`): published by the Principal or Admin (G-05) to everyone,
  staff, parents or learners; a grade narrows parents and learners only. Read and acknowledged "if
  targeted" (`can()`: `notice.read`, which needs the actor's `gradeIds`). Never edited: withdraw and
  publish again. Publishers see who has acknowledged and who hasn't. Audited as
  `notice.publish|withdraw` and `noticeAcknowledgement.create`.
- **Consent** (`src/server/db/consent.ts`): forms for the school or one grade, created by the
  Principal or Admin (provisional, G-30). A linked parent gives, refuses or withdraws
  per child. Append-only: the latest record from either guardian is the current answer. Answers
  are taken until the form is closed; the due date is "reply by". Audited as
  `consentRequest.publish|close` and `consent.granted|denied|withdrawn`.
- **Office hours** (`src/server/services/officeHours.ts`): pure `isOpen`, `nextOpening` and
  `deliverAt`, in the school's timezone, Monday to Friday, not tied to terms. Messages written
  outside office hours are held until the next opening, never refused.
- **Support mode** no longer reads parent-staff messages (private correspondence): removed from
  `SUPPORT_READABLE` (G-29).
- **Screens:** `/principal/notices`, `/principal/consent` and `/admin/notices`, `/admin/consent`
  (publish, follow up; detail pages per item), `/teacher/notices`, `/parent/notices`,
  `/learner/notices`, `/parent/consent`, `/teacher/appointments`, `/parent/appointments`,
  `/teacher/messages` and `/parent/messages` (each with a conversation page), and a parent home
  with their children and what's waiting.
- **Appointments** (`src/server/db/appointment.ts`): a Teacher, HOD or Principal offers their own
  future, non-overlapping slots. A linked parent books one with a teacher of their child, with a
  reason category and a short note; the staff member confirms or declines; either side cancels. A
  reschedule moves a live booking to another free slot of the same staff member in one transaction
  (old one cancelled, new one linked by `rescheduledFromId`): the parent's move waits for
  confirmation again, the staff member's is confirmed. The Principal reads all appointments but
  doesn't act on others'. Audited as `consultationSlot.create|archive`,
  `appointment.request|confirm|decline|cancel|reschedule`.
- **Messaging** (`src/server/db/message.ts`): one conversation per parent, child and staff member;
  only a staff member who teaches the child (routing), only the two people in it can read it (not
  the other guardian, the Principal, the Admin or support mode, G-29). Plain text up to 1,000
  characters, never edited. `deliverAt` comes from `officeHours.deliverAt()` on the server: a
  message written outside office hours is held, seen only by its author ("held until …"), and
  appears for the other side and is emailed once office hours open. The staff member marks a
  conversation as dealt with; the parent writing again reopens it. Limits per parent per day: 3
  new conversations, 10 messages. Audit rows hold ids, length and times, never the text.
- **Email notifications** (`src/server/db/notify.ts`): one idempotent dispatcher over outbox
  fields (`Notice.emailedAt`, `Appointment.notifiedStatus`, `Message.notifiedAt`). It claims each
  item with a conditional update before sending, so nothing is emailed twice. Actions run it for
  their school after the response (`after()`); `pnpm notify:dispatch` runs it for every school and
  is what delivers held messages' emails once office hours open, so **schedule it every few
  minutes on weekdays on the pilot host**. Emails say who and what and link to the app; they never
  contain message text or booking notes. One system audit row per item (counts only).
- **Seed:** three notices (marked as already emailed), one Grade 10 consent form, and meeting
  slots on the next two weekdays for `teacher-1` and `hod-1`.

## Closing the accountability loop (week 10)

Scorecard and evidence: [audit-scorecard.md](audit-scorecard.md). MSP demo:
[msp-demo-script.md](msp-demo-script.md). The whole loop is one test:
`tests/integration/accountability-loop.test.ts`.

- **Exceptions dashboard** (`src/server/db/dashboard.ts`): `/principal` (whole school) and `/hod`
  (own departments) are home pages listing curriculum delays (red pacing), uncovered classes today,
  open verifications (report counts, never reporters), overdue referrals and pending appointments.
  Each list is built by the module that owns it, so it keeps that module's permission rule
  (pending appointments: the Principal all, an HOD their own, per matrix v1.0). Trends for the last
  4 weeks are counts only; "active users" means anyone with an audit row that week. An HOD heading
  no department, or a school with no departments, gets an empty state, not "forbidden".
- **CSV export** (`/teacher/exceptions/export/[list]`): `dashboard.export`; the audit row is
  written before any data leaves. Cells are formula-safe (`src/lib/csv.ts`, shared with the
  platform audit export).
- **Detection → action** (`getReferralDraft`, `/teacher/referrals/new`): "Start a referral" links
  from a red learner (risk list), an upheld missed-lesson report (verification queue) and red
  pacing (dashboard) open a pre-filled form. A referral is about one learner, so for a class-level
  source the person picks the learner from that class. **Nothing is created until a person
  submits**; upholding a report never creates one. `Referral.source/sourceRef/sourceLabel` record
  where it came from (migration `20261123090000_referral_source`, CHECK-constrained), re-checked
  on submit (same school, visible to the person, upheld, learner in the class); staff see "Started
  from: …"; the audit row carries the source.
- **Parent visibility** (`src/server/db/parentView.ts`): on the parent home, each linked child's
  attendance this term and their referrals' status, dates and outcome once closed (referral.read
  for parents is "outcome only"). The query selects only those fields. `getReferral` (the staff
  view: reason, log, owner, source) refuses parents at the data layer.
- **Emails** (`src/server/db/notify.ts`, same dispatcher): relief assignments
  (`ReliefAssignment.notifiedStatus`: assigned → relief teacher and Admin office; confirmed →
  relief teacher; a declined assignment is deleted, so never emailed) and a daily overdue-referral
  digest (claims a `NotificationDigest` row per school and date; office hours only; owners and the
  Principal; counts only).
- **Meeting outcomes**: after a confirmed meeting starts, its staff member records attended /
  no-show and a staff-only note, once (`appointment.outcome`; CHECK in migration
  `20261126090000_week10_carryovers`). The parent sees whether it took place.
- **Next.js 16.4.6** (from 16.4.3): seven moderate advisories, mostly cache disclosure/poisoning in
  `use cache` and Cache Components, which this app uses.

## System administration (G-21–G-27)

> **MVP expansion note:** system_admin is a deliberate MVP expansion beyond the MVP Development
> Plan role list. The Product Brief section 4 supports the role. Recommend MSP sign-off.

- **Flag, not a role.** `User.isSystemAdmin` (G-22), read from the database on every request by
  `getSessionContext()`. The `Role` enum is unchanged. The first system admin comes only from
  `pnpm system:add-admin` (G-23); later ones accept a `kind = system_admin` invitation.
- **Platform actor.** `loadPlatformActor()` / `authorizePlatform()` (`src/server/db/actor.ts`) feed
  `can()` a `PlatformActor`. System admins manage the school registry (create, suspend, archive),
  invite staff roles into any school (never parent or learner, G-24), keep the integrations
  register (G-25) and read the platform audit log. They read **no** school content outside support
  mode.
- **Support mode.** One `SupportAccessSession` per admin at a time (partial unique index), for one
  school, for at most 120 minutes (CHECK constraint). While it's open, `getSessionContext()` returns
  that school as `activeSchoolId` with `role = null` and `support` set. The normal data layer then
  serves reads through `can()` (support-readable resources only). Writes are refused three times
  over: `can()`, `authorize()` / `authorizePlatform()`, and `audit()`, which every write calls in
  its own transaction. Entry, every `/system` page view and exit (manual or expiry) each write one
  platform audit row. An expired session is closed on the next request.
- **Platform audit rows.** `scope = platform`, `schoolId` = the school acted on or null (G-27).
  Platform actions use snake_case names (`school_create`, `support_view`, `integration_archive`, …).
  School audit views filter `scope = school`; `/system/audit` shows only `scope = platform`.
- **School lifecycle.** `School.status` (active, suspended) plus `archivedAt`. Memberships of a
  suspended or archived school stop resolving, so its members can't sign in to it or enter it.
- **Invitations** are one table with `kind` (G-26). A CHECK constraint enforces the shape
  (school → schoolId + role; system_admin → neither). School-scoped reads filter `kind = school`.
- **Week 4 dependency.** `LessonRecord` arrives with the curriculum tracker. Support-mode access to
  lesson records is covered by `can()` unit tests today. Integration tests use learner records.

## Seed data (G-17)

`pnpm db:seed` writes one fictional school into the development database (refuses `sph_test` and
production): 6 grades and classes, 20 staff, 150 learners with username logins, 120 parents,
150 guardian links and a conflict-free 210-lesson timetable for each of two terms: 2026 Term 4
(13 Oct – 9 Dec 2026, the demo term running now) and 2027 Term 1. The demo term also has 252
CAPS-style topics (six weeks × seven subjects × six grades) and lesson records for weeks 1–2,
spread so every teacher's pacing shows Behind, On pace and Ahead. Learner early-warning
data (week 8) is dated relative to the day the seed runs, not to that fixed history: a register
for every learner on the weekdays of the 14 days up to yesterday, missed work across the 28-day
risk window, and one overdue referral in 10A, so every class shows red, amber and green learners.
Re-run the seed before a demo to bring it up to date. It creates only what
is missing and never deletes, so re-running changes nothing. The plan is pure data in
`prisma/seed-plan.ts`, unit-tested for shape and for no double-booking.

**Riverside High School** (`prisma/riverside.ts`) is a second, separate demo school for
presentations, written by the same `pnpm db:seed` run: one account per role (shared demo password
`Password123!`; the learner signs in by username, G-03/G-09), Grades 10–11, three classes, a
weekday timetable in 2026 Term 4 and 2027 Term 1 with weekly topics, a red, an amber and green
learners in the Teacher's class 10A (registers for the last 14 days, missed work across the risk
window, both by date), one open referral, one Grade 10 parents' notice and consent form, and the
Teacher's meeting slots on the next two weekdays. Same rules as the main seed: creates only what is
missing, only in the school it created (its own metadata marker), one system audit row per record
type. `tests/integration/riverside.test.ts` runs the same writer on the test database and signs in
as each account to prove what each role sees.

## Email (decision G-12)

`sendEmail()` uses Resend when `RESEND_API_KEY` is set, otherwise SMTP to the local Mailpit
container (inbox at http://localhost:8025). It never sends to `.internal` addresses (G-09).

## Tests

- `pnpm test`: Vitest unit + integration tests. Integration tests use the `sph_test` database in
  the local Docker Postgres (created, migrated and emptied at the start of each run) and Mailpit.
- `pnpm test:e2e`: Playwright against a production build on port 3100, phone-sized viewport,
  same test database. Not part of `pnpm verify` (it takes about 2 minutes); run it before merging
  to `main`.

## Known limitations

1. **Optional tenant links use simple foreign keys.** Prisma does not allow composite foreign keys
   on optional relations, so these three links are not protected by the database:
   - `Department.hodMembershipId`
   - `Class.registerTeacherMembershipId`
   - `ClassSubject.teacherMembershipId`
   - `LessonRecord.topicId`

   The same-school (and role) check for the first three is `assertSchoolMember()` in
   `src/server/db/links.ts`, tested in `tests/integration/data-layer.test.ts`. `markLesson()`
   checks the topic's school, subject, grade and term (`tests/integration/lesson-records.test.ts`).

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
Tenant safety is enforced in the data layer instead of the schema. Delivered in week 2:

1. Every school-scoped query in `src/server/db/` refuses to run when `activeSchoolId` is null
   (`tenant()` → `requireActiveSchool()`).
2. Every school-scoped server action goes through those functions, so it hits the same guard.
3. Tests: a school-scoped call throws `ACTIVE_SCHOOL_REQUIRED` with a null `activeSchoolId`, for
   every data-layer aggregate (`tests/integration/data-layer.test.ts`, `tenant-guard.test.ts`).
4. Tests: a session with `activeSchoolId` = School B cannot read or write School A rows.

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

## Deployment / Hosting

Not deployed yet. The pilot host is planned on **AWS Cape Town (`af-south-1`)**. When it is set
up, these are required, not optional:

1. **Schedule `pnpm notify:dispatch` (week 9).** Run it every 5 minutes, at least Monday to
   Friday; it is idempotent, so running it more often (or every day) is harmless. It sends the
   emails for messages held outside office hours once they open; actions only send their own
   school's emails at the time of the write. **Without the schedule, held messages are still
   delivered in the app at 08:00, but nobody is emailed about them.** On AWS, use EventBridge
   Scheduler (or a cron on the app host) running the script with the app's environment, e.g.
   `*/5 * * * 1-5`. Watch its output: it prints how many notices, appointment changes and
   messages it sent.
2. **Run as a long-lived Node server** (`pnpm build` then `pnpm start`, or a container). Actions
   use `after()` to email after the response; a platform that freezes the process straight after
   responding would drop those emails until the next scheduled run.
3. **Environment:** `DATABASE_URL` (managed Postgres in `af-south-1`), `BETTER_AUTH_SECRET`,
   `BETTER_AUTH_URL` (the public https URL; email links are built from it), `RESEND_API_KEY` and
   `EMAIL_FROM` (G-12; the sending domain is an open MSP question), `NODE_ENV=production`.
4. **Migrations:** `pnpm db:deploy` on each release. Never `pnpm db:seed`: it refuses production.
5. **Backups:** the managed database's automated backups replace `pnpm db:backup`.

## Theme and brand (v0.4.1)

- **Colour tokens live only in `src/app/globals.css`** (`:root`, OKLCH, light only). Don't
  hardcode colours (hex, rgb, or Tailwind palette classes such as `bg-emerald-100`) anywhere else.
  Use the token names: `primary`, `link`, `brand-accent`, `success`/`warning`/`info`
  (`-soft` for backgrounds, `-strong` for text), `badge-*`. The one exception is
  `src/app/manifest.ts`, which browsers read outside the page, where CSS variables don't exist.
- Brand magenta (`brand-accent`) is never used behind text: white on it fails AA (4.14:1).
- Focus always shows `--ring` (brand purple): form controls use their ring utility, everything
  else gets a 2 px outline (`globals.css` base layer).
- **The MSP vendor logo is currently used as the product mark.** A dedicated School Performance Hub
  logo is planned before wider rollout.
- **Red/amber/green indicators (week 4 pacing, week 8 learner risk) must stay red, amber and green**
  (the `success`/`warning`/`destructive` tokens, never brand colours), and must always carry a
  second cue: text labels (Behind / On pace / Ahead) and, for learner risk, an icon shape as well.

## Versions and weeks

Week numbers and version tags diverged when system administration was inserted as `v0.4`
(15 Oct 2026) and the brand pass as `v0.4.1`. The week-4 curriculum tracker ships as `v0.5`, not
the plan's `v0.4`. Weeks 4–6 merged together as `v0.5`. Week 7 was tagged `v0.7.0` to bring the
tag back in line with the week number (there is no `v0.6`).

## Local setup

See the [README](../README.md).
