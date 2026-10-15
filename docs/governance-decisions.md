# Governance decisions

Safeguarding, POPIA and access decisions that shape the code. Each entry records who decided, when,
and why. Change an entry only with a new dated decision; don't edit history.

## Standing rules

1. Fictional schools and learners only until the POPIA impact assessment is signed off. No real
   learner or staff data in any environment, including local and preview.
2. Every school-owned record carries a `schoolId`.
3. A learner report never changes a staff record on its own. Only a verified HOD decision
   (or Principal, for reports about an HOD's own lessons) can.
4. Learner reports are verification signals, not findings of misconduct. There is no automatic
   discipline, and reports are never public.
5. No integration (SA-SAMS, EMIS or any departmental system) is implied in the UI or code until it
   is formally approved and tested.
6. Identifiable school data is never used to train public AI services.

## Decisions log

| #    | Date       | Decision                                                                                                                                                                                                                                               | Reason                                                                                                                                                           | Decided by              |
| ---- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| G-01 | 2026-10-14 | **Teachers cannot see who reported their missed lessons.** They see the report count and the slot only. HOD and Principal see learner identities.                                                                                                      | Safeguarding: protects learners from retaliation. HOD/Principal need identities to spot abuse of the reporting channel.                                          | Minathi (project owner) |
| G-02 | 2026-10-14 | **Staff status (present / leave / duty) is recorded by the Admin office and the Principal only.** Teachers can view their own status.                                                                                                                  | Matches how schools run, and prevents a teacher marking themselves present when they are not.                                                                    | Minathi                 |
| G-03 | 2026-10-14 | **Learners log in with a school-issued username and password** (Better Auth username plugin). Email is not required for learners. Parents and staff use email.                                                                                         | Many learners have no email address; minimises personal data collected from minors.                                                                              | Minathi                 |
| G-04 | 2026-10-14 | **Retention settings are two-step:** Admin edits, Principal approves.                                                                                                                                                                                  | No single person can shorten retention of records.                                                                                                               | Minathi                 |
| G-05 | 2026-10-14 | **Only Principal/SMT and Admin can publish notices in the MVP.** HOD and teacher notice publishing is after MVP.                                                                                                                                       | Keeps official school communication controlled during the pilot.                                                                                                 | Minathi                 |
| G-06 | 2026-10-14 | **MFA is required for HOD, Principal/SMT and Admin** (implemented in week 11).                                                                                                                                                                         | These roles can see learner identities, reports and exports.                                                                                                     | Minathi                 |
| G-07 | 2026-10-14 | **Auth tables are global**; the school link lives on `Membership`.                                                                                                                                                                                     | One person can belong to more than one school. Tenancy is still enforced on every school-owned table.                                                            | Minathi                 |
| G-08 | 2026-10-14 | **First pilot school: public, CAPS, Grades 8–12.** Grade, Term and Subject stay configurable for private schools later.                                                                                                                                | Pilot scope.                                                                                                                                                     | Minathi                 |
| G-09 | 2026-10-14 | **Learner accounts use a synthetic email `{username}@learners.{school-slug}.internal`.** It is never delivered to, is never shown to users, and can be replaced by a real address later. Learners log in with username + password only (extends G-03). | Better Auth requires a unique email on every user; this satisfies it without collecting a minor's email address. `.internal` is a reserved, non-routable domain. | Minathi                 |
| G-10 | 2026-10-14 | **Development is fully local until further notice:** no GitHub, Vercel or Neon. Local Docker Postgres is the only database.                                                                                                                            | Keeps all data (fictional for now) on one machine; the move to cloud for the pilot is a deliberate later step.                                                   | Minathi                 |

## POPIA

- **Owner of the POPIA impact assessment:** MSP information officer.
- **Due:** week 10 (by 18 Dec 2026).
- **Status:** not started — to be flagged to MSP this week. This is not a development decision.
- Until sign-off, the pilot runs on fictional data only (plan fallback).

## Open items for MSP (week 1)

- [ ] Hosting budget for the pilot (not blocking; continue on Vercel + Neon with fictional data)
- [ ] Email domain for notifications
- [ ] Hiring/onboarding timing for the pilot and stage 2, and who approves it
- [ ] Name of the MSP senior reviewer who signs off the role matrix, week 5 prototype and pilot readiness
- [ ] Confirm the POPIA owner and week-10 due date with the information officer
