# MSP demo: the closed accountability loop (week 10)

About 15 minutes. It shows one problem travelling the whole loop: a lesson that didn't happen is
reported, verified, turned into support for a learner, followed up, and closed, with leadership
and the parent seeing it at each point, and nothing happening automatically.

All data is fictional: **Riverside High School**, the demo school.

## Before you start

1. On the morning of the demo: `pnpm db:up`, then `pnpm db:seed`. This refreshes the registers,
   missed work and meeting slots, which are dated from the day the seed runs.
2. Present on a **school day in term** (13 Oct – 9 Dec 2026 or 13 Jan – 26 Mar 2027), **after
   07:45**, so Period 1 has started.
3. Use one browser window per person (or private windows), sized like a phone if you can.
4. Every account's password is **`Password123!`**.

| Who       | Sign in with                 |
| --------- | ---------------------------- |
| Teacher   | `teacher@riverside.test`     |
| HOD       | `hod@riverside.test`         |
| Principal | `principal@riverside.test`   |
| Parent    | `parent@riverside.test`      |
| Learner   | username `learner.riverside` |
| Admin     | `admin@riverside.test`       |

## The story

### 1. The learner reports a missed lesson (1 min)

**Learner** (Sipho). On **Today's lessons**, tap **Report: lesson did not take place** on
Period 1 Mathematics, and confirm.

> Say: reports are neutral, limited to three a day, and the teacher never sees who made them.

### 2. The teacher responds (1 min)

**Teacher** (Themba Zulu). **Lesson reports** shows one report about Mathematics 10A, with a count
and no names. Write a short response, e.g. "I was called to a meeting."

### 3. The HOD verifies (2 min)

**HOD** (Grace Mahlangu). The home page is now the **Exceptions** dashboard: point out **Open
verifications: 1**, plus **Curriculum delays** if any class is red. Open **Verification**, read the
teacher's response, pick a recovery date and tap **Uphold: did not take place**.

> Say: only an upheld decision changes the lesson record. Nothing touches the teacher's account,
> and nothing else happens on its own.

### 4. The HOD starts a referral from it (2 min)

On the same report, tap **Start a referral for a learner in 10A**. The form opens pre-filled:
"Started from: Verified missed-lesson report: Mathematics, 10A, …" and a suggested reason.

Choose **Sipho Ndlovu**, set **Themba Zulu** as owner and a due date, then **Create referral**.

> Say: the system suggests; a person decides. Nothing is created until they submit, and the
> referral records exactly where it came from.

Optional: on **Learners**, show Lerato Khumalo in red with her reasons and the same **Start a
referral** link.

### 5. The Principal sees the school's exceptions (3 min)

**Principal** (David Nkosi). The **Exceptions** dashboard shows the whole school in five lists:
curriculum delays, uncovered classes today, open verifications, overdue referrals and pending
appointments, with **Trends** underneath (counts only, no names).

Tap **Export CSV** on any list that has items.

> Say: an HOD sees the same page for their department only. An open referral that passes its due
> date appears under Overdue referrals, and the owner and the Principal get a daily email digest.
> In a freshly seeded demo nothing is overdue yet.

### 6. The teacher closes the referral (1 min)

**Teacher.** **Referrals** → Sipho's referral. Log an action, e.g. "Extra lesson on Thursday", then
**Close with an outcome**, e.g. "Sipho has caught up on the missed work."

### 7. The parent sees the outcome (2 min)

**Parent** (Nomsa Ndlovu). The home page shows **Sipho Ndlovu · 10A**: attendance this term, and
under **Support from the school**, the referral as **Completed** with its outcome.

> Say: the parent sees the status, dates and outcome, never the reason, staff notes or anyone
> else's child. Show the rest of the parent portal if time allows: notices, consent, booking a
> meeting with the teacher, messages held to office hours.

### 8. It's all on record (1 min)

**Admin** (Ayesha Patel). **Audit log**: the report, the response, the decision, the referral,
the export and the closure, each with who and when.

## If something looks off

- **No lessons today:** it's a weekend, before 07:45, or outside term.
- **No red learner, or no meeting slots:** re-run `pnpm db:seed`.
- **No report button on Period 1:** Sipho has reported it already, or used today's three
  reports. Use another lesson, or re-seed into a fresh database.

## Questions to put to MSP

1. When is the POPIA impact assessment? No live data until it's signed off.
2. What is the hosting budget for AWS Cape Town? Encryption at rest and managed backups depend on it.
3. Can MSP confirm the pacing and risk thresholds? Today's values are provisional.
4. Are lesson-plan moderation, assessment deadlines and document delivery needed for the pilot, or
   after it?
