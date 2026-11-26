# MVP audit scorecard (after week 10)

Updated 26 Nov 2026 against the MVP audit of 23 Nov 2026. Status reflects what is built and
tested, not what is planned. Fictional data only; no live data until POPIA sign-off.

✅ done · 🟡 partly done · ⬜ not started

| #   | Component            | 23 Nov | Now | Main change in week 10                                    |
| --- | -------------------- | ------ | --- | --------------------------------------------------------- |
| 1   | Identity & hierarchy | ✅     | ✅  | —                                                         |
| 2   | Curriculum tracker   | 🟡     | 🟡  | Red pacing now starts a referral; lesson plans deferred   |
| 3   | Lesson verification  | ✅     | ✅  | Relief assignments are now emailed                        |
| 4   | Learner intervention | 🟡     | ✅  | Detection → action links, escalation digest, trends       |
| 5   | Parent access        | 🟡     | ✅  | Parents see their child's attendance and referral outcome |
| 6   | Leadership dashboard | ⬜     | ✅  | Exceptions dashboard, trends, audited CSV export          |
| 7   | Governance           | 🟡     | 🟡  | Unchanged; MFA, retention, POPIA are week 11 / MSP        |

## The accountability loop

All three breaks found on 23 Nov are closed. The whole loop runs end to end in one test,
`tests/integration/accountability-loop.test.ts`:

| Step                                                    | Status | Evidence                                                                        |
| ------------------------------------------------------- | ------ | ------------------------------------------------------------------------------- |
| Teacher marks a lesson                                  | ✅     | `markLesson`, step 1                                                            |
| HOD reviews pace (red alert, comment)                   | ✅     | `getDepartmentPacing`, `addPacingNote`, step 2                                  |
| Learner reports a missed lesson; teacher never sees who | ✅     | `reportMissedLesson`, `getMyCases`, step 3                                      |
| HOD verifies after the teacher's response               | ✅     | `decideCase`, step 4                                                            |
| **Break 1:** a person starts a referral from it         | ✅     | `getReferralDraft`, `createReferral` with `source`, step 5                      |
| **Break 3:** leadership sees it overdue; CSV audited    | ✅     | `getExceptions`, `exportExceptionsCsv`, step 6                                  |
| **Break 2:** the parent sees the outcome                | ✅     | `getMyChildrenOverview`, step 7                                                 |
| Every step audited, in order                            | ✅     | step 8                                                                          |
| Nothing automatic; no discipline                        | ✅     | step 4: upholding creates no referral and leaves the teacher's membership as is |

## Evidence by component

### 1. Identity and hierarchy ✅

- Tenants, roles, setup and the timetable as on 23 Nov. Every permission decision goes through
  `can()` (`src/server/auth/permissions.ts`; tests in `permissions.test.ts`).
- Tenant separation is tested across schools, including the two seeded schools
  (`tests/integration/riverside.test.ts`).

### 2. Curriculum tracker 🟡

- ✅ Lesson marking, weekly topics, HOD pacing with red/amber/green alerts and comments.
- ✅ New: red pacing on the dashboard links to "Start a referral" (`/teacher/referrals/new`).
- ⬜ Lesson-plan upload/moderation and assessment deadlines: not built, **pending MSP decision**
  (pilot or post-pilot).

### 3. Lesson verification ✅

- ✅ Educator status, uncovered classes, suggested relief, Admin confirmation.
- ✅ New: relief emails. Assignment emails the relief teacher (provisional) and the Admin office (to
  confirm); confirmation emails the relief teacher (`src/server/db/notify.ts`;
  `tests/integration/carryovers.test.ts`).
- ✅ Learner reports, HOD verification, right of response, audit history.
- ✅ **Hard requirement held:** an unverified report never changes a staff record; upholding one
  changes only the lesson record and never creates a referral or touches the teacher's account
  (`accountability-loop.test.ts` step 4).

### 4. Learner intervention ✅

- ✅ Risk list with red/amber/green and visible reasons (attendance and missed work).
- ✅ New: "Start a referral" from a red learner, a verified report or red pacing. Always a person's
  action: the form is pre-filled and nothing is created until it is submitted. Each referral
  records its source (`Referral.source`), shown to staff as "Started from: …"
  (`tests/integration/dashboard.test.ts`, `tests/e2e/leadership.spec.ts`).
- ✅ New: escalation. Overdue referrals are on the Principal's and HOD's exceptions dashboard,
  and a daily digest emails each owner and the Principal, with counts only (no learner names).
- ✅ Parent contact is logged on the referral.
- ✅ New: leadership trends with counts only (no names).
- 🟡 Risk thresholds are still provisional, **pending MSP**.

### 5. Parent access ✅

- ✅ Meeting booking with reason categories, routing, confirmation and rescheduling.
- ✅ New: meeting outcomes. After a confirmed meeting, staff record whether it took place and a
  staff-only note; the parent sees whether it took place.
- ✅ New: the parent home shows each child's attendance this term and their referrals' status and
  outcome, nothing else (`src/server/db/parentView.ts`; `tests/integration/parent-view.test.ts`,
  `tests/e2e/parent-visibility.spec.ts`). The staff referral view is refused to parents at the
  data layer.
- ✅ Notices with acknowledgement, digital consent, bounded messaging with office hours.
- ⬜ Document delivery: not built, **pending MSP decision**.

### 6. Leadership dashboard ✅

- ✅ `/principal` (whole school) and `/hod` (own departments): curriculum delays, uncovered
  classes, open verifications, overdue referrals and pending appointments
  (`src/server/db/dashboard.ts`).
- ✅ Trends for the last 4 weeks, counts only: lessons marked and completion rate, verification
  outcomes, referrals closed and days to close, active users.
- ✅ CSV export of each list; every export writes an audit row before any data leaves.
- ✅ Role boundaries: each list keeps its own permission rule. District roles are out of the MVP.

### 7. Governance 🟡

- ✅ Audit log on every write, export and support access; consent records; moderated learner
  reports.
- ⬜ MFA for HOD, Principal and Admin, retention settings, rate limiting and security headers:
  **week 11**.
- 🟡 Dependencies: Next.js upgraded to 16.4.6 for seven moderate advisories. Other advisories in
  transitive packages remain for the week-11 dependency audit.
- ⬜ POPIA impact assessment: **escalated to MSP**; blocks any live data.

## Cross-cutting

- ✅ The five journeys (teacher, HOD, principal, parent, learner) have a phone-sized smoke test on
  the Riverside demo school (`tests/e2e/journeys.spec.ts`).
- ⬜ Offline service worker and testing on a low-cost Android phone: weeks 11–12.

## Escalated to MSP (not blocking code)

1. **POPIA impact assessment date.** Blocks the pilot with live data.
2. **Hosting budget** (AWS Cape Town). Blocks encryption at rest and managed backups.
3. **Pacing and risk thresholds.** Provisional values are a pilot risk.
4. **Lesson-plan moderation, assessment deadlines and document delivery:** pilot or post-pilot?
