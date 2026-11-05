# Prototype demo (week 5, MSP checkpoint)

A 15-minute walk-through of the fictional school, Umthombo High School. Everything shown is
fictional seed data.

> **Check the date first.** Pacing uses the real date. The seeded lesson history ends on 23 Oct
> 2026 (end of week 2 of the demo term), which gives a mix of red, amber and green during week 3
> (26 Oct – 1 Nov). Later than that, classes drift to red because no newer lessons are marked.
> Before a later demo, move `DEMO_HISTORY_THROUGH` and the `COVERED` counts in
> `prisma/seed-plan.ts` forward to the week before the demo, then re-seed a fresh database.
> Learner risk data doesn't need this: it is dated relative to the day `pnpm db:seed` runs, so
> just re-run the seed on the morning of the demo.

## Before the demo

1. `pnpm db:up`, then `pnpm db:deploy` and `pnpm db:seed`.
2. `pnpm dev` and open http://localhost:3000.
3. Use two browser windows (or one private window) so the HOD and the teacher can be signed in at
   the same time. Every account's password is `Seed-Umthombo-2027!`.

## Walk-through

| Step | Sign in as                        | Open                | Show                                                                                     |
| ---- | --------------------------------- | ------------------- | ---------------------------------------------------------------------------------------- |
| 1    | `teacher04@umthombo-high.test`    | `/teacher/today`    | Today's lessons from the timetable. Mark one Done with its topic in one tap.             |
| 2    | same                              | `/teacher/today`    | Mark another Not done: reason (e.g. load shedding) and a recovery date.                  |
| 3    | same                              | `/teacher/pacing`   | Own pacing per class: 10A is behind, with the HOD's comment waiting.                     |
| 4    | `hod.sciences@umthombo-high.test` | `/hod/pacing`       | Red/amber/green for the department, red first, with the thresholds stated.               |
| 5    | same                              | open Maths 10A      | Term plan (overdue topics), lessons not done, the comment thread. Acknowledge the alert. |
| 6    | `teacher04@umthombo-high.test`    | `/teacher/pacing`   | Open 10A and respond to the HOD.                                                         |
| 7    | `principal@umthombo-high.test`    | `/principal/pacing` | The whole school, filterable by department.                                              |
| 8    | `hod.sciences@umthombo-high.test` | `/hod/curriculum`   | How the plan gets in: topics per grade and week, archived rather than deleted.           |
| 9    | `admin@umthombo-high.test`        | `/admin/audit`      | Every mark, comment and acknowledgement from the demo, with who and when.                |
| 10   | same                              | `/teacher/pacing`   | Refused: the School Admin never sees performance data (G-19).                            |

## Questions to settle with MSP

- **Alert thresholds:** amber at 1 week behind and red at 2 are provisional. Are these right, and
  should they differ by phase (Grades 8–9 vs FET)?
- **Lesson reasons (G-20):** is the list of reasons for "not done" complete?
- **Who acknowledges:** HOD for the department and the Principal for everyone. Should a deputy
  principal also acknowledge?
- **Topic entry:** is one-at-a-time entry enough for the pilot, or is CSV import needed first?
- **MVP scope:** confirm weeks 6–12 (relief, missed-lesson reports, early warning, parents)
  before building further.
- **Sign-off:** who signs off this prototype (open question in `docs/governance-decisions.md`)?
