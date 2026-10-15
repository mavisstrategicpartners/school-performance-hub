# School Performance Hub — Role and Permission Matrix (MVP)

**Version 1.0 for MSP sign-off · Week 1 · 14 Oct 2026 · Prepared by Minathi Shezi**

> **Every permission in this matrix applies only inside the user's own school.** No MVP role can
> see or change another school's data. This is enforced in the database and in every query, not
> only in the user interface.

## How to read this

The six MVP roles are Learner, Parent, Teacher, HOD, Principal/SMT and School Admin. Access depends
on **role plus relationship**: a teacher sees their own classes, an HOD their department, a parent
their linked children.

| Term       | Meaning                                    |
| ---------- | ------------------------------------------ |
| **All**    | Everything in the school                   |
| **Own**    | The user's own classes, lessons or records |
| **Dept**   | The HOD's department                       |
| **Linked** | The parent's linked children               |
| **Read**   | View only                                  |
| **—**      | No access                                  |

School Admin is a **setup role**, not a superuser. It builds the school's structure and accounts but
cannot see learner risk, missed-lesson reports or referrals. An HOD or Principal who also teaches gets
teacher access to the classes they teach.

## Matrix

| Action                                                     | Learner                                      | Parent                          | Teacher                                                  | HOD                       | Principal/SMT                     | Admin       |
| ---------------------------------------------------------- | -------------------------------------------- | ------------------------------- | -------------------------------------------------------- | ------------------------- | --------------------------------- | ----------- |
| **Identity & setup**                                       |                                              |                                 |                                                          |                           |                                   |             |
| Edit school settings                                       | —                                            | —                               | —                                                        | —                         | Read                              | All         |
| Invite / deactivate users, assign roles                    | —                                            | —                               | —                                                        | —                         | Read                              | All         |
| Manage grades, classes, subjects, departments, terms       | —                                            | —                               | Read (own)                                               | Read (dept)               | Read                              | All         |
| Edit timetable                                             | —                                            | —                               | —                                                        | —                         | Read                              | All         |
| View timetable                                             | Own class                                    | Linked                          | All (read)                                               | All (read)                | All (read)                        | All         |
| **Curriculum tracker**                                     |                                              |                                 |                                                          |                           |                                   |             |
| Manage curriculum topics (entry + CSV)                     | —                                            | —                               | —                                                        | Dept                      | Read                              | All         |
| Mark lesson done / not done, with reason and recovery date | —                                            | —                               | Own slots + assigned relief slots                        | Own teaching only         | Own teaching only                 | —           |
| View lesson records and pacing                             | —                                            | —                               | Own                                                      | Dept                      | All                               | —           |
| Comment on / acknowledge pacing                            | —                                            | —                               | Respond (own)                                            | Dept                      | All                               | —           |
| **Lesson verification**                                    |                                              |                                 |                                                          |                           |                                   |             |
| Record staff status (present / leave / duty)               | —                                            | —                               | Read (own)                                               | Read (dept)               | All                               | All         |
| View uncovered classes                                     | —                                            | —                               | —                                                        | Dept                      | All                               | All         |
| Assign relief                                              | —                                            | —                               | —                                                        | Dept                      | All                               | —           |
| Confirm relief assignment (cannot initiate)                | —                                            | —                               | —                                                        | —                         | —                                 | All         |
| Submit "scheduled lesson did not take place" report        | Own class slots (one per slot, rate-limited) | —                               | —                                                        | —                         | —                                 | —           |
| View missed-lesson reports                                 | Own submissions (status only)                | —                               | About own lessons: count and slot only, no learner names | Dept                      | All                               | —           |
| Respond to a report (right of response)                    | —                                            | —                               | Own                                                      | —                         | —                                 | —           |
| **Verify a report** (the only way a lesson record changes) | —                                            | —                               | —                                                        | Dept, **not own lessons** | All, including reports about HODs | —           |
| View pattern flags                                         | —                                            | —                               | —                                                        | Dept                      | All                               | —           |
| **Learner intervention**                                   |                                              |                                 |                                                          |                           |                                   |             |
| View learner risk list (red/amber/green + reasons)         | —                                            | —                               | Own classes                                              | Dept classes              | All                               | —           |
| Create referral                                            | —                                            | —                               | Own learners                                             | Dept learners             | All                               | —           |
| Act on referral, log parent contact                        | —                                            | —                               | As assigned owner                                        | As assigned owner         | All                               | —           |
| Close referral                                             | —                                            | —                               | As assigned owner                                        | As assigned owner         | All                               | —           |
| Receive overdue-referral escalation                        | —                                            | —                               | —                                                        | —                         | All                               | —           |
| See referral outcome and contacts                          | —                                            | Linked (no internal notes)      | —                                                        | —                         | —                                 | —           |
| **Parent access**                                          |                                              |                                 |                                                          |                           |                                   |             |
| Create consultation slots                                  | —                                            | —                               | Own                                                      | Own                       | Own                               | —           |
| Book / reschedule appointment                              | —                                            | With linked children's teachers | Confirm own                                              | Confirm own               | Confirm own                       | —           |
| Publish notices                                            | —                                            | —                               | —                                                        | —                         | All                               | All         |
| Read / acknowledge notices                                 | If targeted                                  | If targeted                     | If targeted                                              | If targeted               | If targeted                       | If targeted |
| Give / withdraw consent                                    | —                                            | Linked                          | —                                                        | —                         | Read                              | Read        |
| Messaging (office hours, routed to the right staff member) | —                                            | To linked children's staff      | Reply (own)                                              | Reply (own)               | Reply (own)                       | —           |
| **Leadership & governance**                                |                                              |                                 |                                                          |                           |                                   |             |
| Leadership dashboard                                       | —                                            | —                               | —                                                        | Dept view                 | All                               | —           |
| CSV export of exception lists (recorded in audit log)      | —                                            | —                               | —                                                        | Dept                      | All                               | —           |
| View audit log                                             | —                                            | —                               | —                                                        | —                         | Read                              | All         |
| Retention settings (two-step)                              | —                                            | —                               | —                                                        | —                         | Approve                           | Edit        |
| MFA required                                               | No                                           | No                              | No                                                       | **Yes**                   | **Yes**                           | **Yes**     |

## Safeguards built into the matrix

- **A learner report never changes a staff record on its own.** Only a verified HOD decision can
  (or the Principal's, when the report is about an HOD's own lesson). Nobody verifies reports about
  their own lessons.
- **Teachers never see which learners reported a missed lesson.** They see the count and the slot,
  and have a right of response before any decision.
- **Pattern flags trigger review, never automatic discipline.**
- **Exports are logged**, and every create, update and approval is recorded in the audit log.
- **No public sign-up.** All accounts are created or invited by the school.

## Not in the MVP

Owner/board, campus, school-group, circuit, district and provincial roles; system-admin support
access; HOD and teacher notice publishing. These come in later stages of the roadmap.

## Questions for MSP

1. Who is the named MSP senior reviewer signing off this matrix?

## Change log

| Version | Date        | Change                                                                                                                                                      |
| ------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0     | 14 Oct 2026 | HODs manage curriculum topics for their department. Relief: HOD assigns within department, Principal across the school, Admin confirms but cannot initiate. |
| 0.1     | 14 Oct 2026 | First draft.                                                                                                                                                |
