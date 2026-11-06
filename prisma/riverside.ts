// Riverside High School: a second, self-contained fictional demo school for presentations, with one
// account per role and every module so far populated (weeks 1–9). Written by `pnpm db:seed` after
// Umthombo High School; never touches Umthombo's data, and Umthombo never touches it.
//
// - Fictional only. Reserved domains: staff and parent emails on `riverside.test`; the learner signs
//   in by username and has a synthetic `.internal` email that is never delivered (G-03, G-09).
// - One shared demo password for every Riverside account (see RIVERSIDE_PASSWORD).
// - Creates what is missing and never deletes or updates: re-running changes nothing, except that
//   date-relative data (registers, missed work, meeting slots) is topped up to the run date.
// - Only touches the school it created itself (marked in School.metadata).
// - Audit: one system row per record type created this run (G-17).

import type { PrismaClient } from "../src/generated/prisma/client";
import { addDays, localDate } from "../src/lib/dates";
import { RISK_WINDOW_DAYS } from "../src/server/services/risk";

import { WEEKDAYS, earlyWarningDays, weekdayNumber } from "./seed-plan";

export const RIVERSIDE_PASSWORD = "Password123!";
export const RIVERSIDE_MARKER = JSON.stringify({
  seededBy: "prisma/riverside.ts",
  fictional: true,
  demo: true,
});

export const RIVERSIDE_SCHOOL = {
  name: "Riverside High School",
  slug: "riverside-high",
  type: "PUBLIC" as const,
};
const TIMEZONE = "Africa/Johannesburg"; // School.timezone default
const LEARNER_DOMAIN = `learners.${RIVERSIDE_SCHOOL.slug}.internal`; // G-09: never delivered

type Role = "admin" | "principal" | "hod" | "teacher" | "parent" | "learner";

// The six demo accounts, one per role.
export const RIVERSIDE_ACCOUNTS = [
  { key: "admin", role: "admin", name: "Ayesha Patel", email: "admin@riverside.test" },
  { key: "principal", role: "principal", name: "David Nkosi", email: "principal@riverside.test" },
  { key: "hod", role: "hod", name: "Grace Mahlangu", email: "hod@riverside.test" },
  { key: "teacher", role: "teacher", name: "Themba Zulu", email: "teacher@riverside.test" },
  { key: "parent", role: "parent", name: "Nomsa Ndlovu", email: "parent@riverside.test" },
  {
    key: "learner",
    role: "learner",
    name: "Sipho Ndlovu",
    email: `learner.riverside@${LEARNER_DOMAIN}`,
    username: "learner.riverside",
  },
] as const satisfies readonly {
  key: string;
  role: Role;
  name: string;
  email: string;
  username?: string;
}[];

export const GRADES = [
  { name: "Grade 10", sortOrder: 10 },
  { name: "Grade 11", sortOrder: 11 },
];
export const CLASSES = [
  { name: "10A", grade: "Grade 10" },
  { name: "10B", grade: "Grade 10" },
  { name: "11A", grade: "Grade 11" },
];
const ACADEMIC_YEAR = 2027; // as in the Umthombo seed: one class list used by both terms below
export const DEPARTMENTS = [
  { name: "Mathematics & Sciences", hodKey: "hod" },
  { name: "Languages", hodKey: null },
] as const;
export const SUBJECTS = [
  { name: "Mathematics", code: "MAT", department: "Mathematics & Sciences" },
  { name: "Physical Sciences", code: "PHS", department: "Mathematics & Sciences" },
  { name: "English Home Language", code: "ENG", department: "Languages" },
] as const;

// Who teaches what. The Teacher teaches only 10A (two subjects), so they see one class; the HOD
// teaches Mathematics in 10B and 11A. English has no teacher yet (a realistic gap).
export const CLASS_SUBJECTS = [
  { class: "10A", subject: "Mathematics", teacherKey: "teacher" },
  { class: "10A", subject: "Physical Sciences", teacherKey: "teacher" },
  { class: "10A", subject: "English Home Language", teacherKey: null },
  { class: "10B", subject: "Mathematics", teacherKey: "hod" },
  { class: "11A", subject: "Mathematics", teacherKey: "hod" },
] as const;

// The demo term running now and the next one, so lessons and topics exist whichever comes first.
export const TERMS = [
  { academicYear: 2026, number: 4, name: "Term 4", startDate: "2026-10-13", endDate: "2026-12-09" },
  { academicYear: 2027, number: 1, name: "Term 1", startDate: "2027-01-13", endDate: "2027-03-26" },
];
export const PERIODS = [
  { name: "Period 1", sortOrder: 1, startTime: "07:45", endTime: "08:40", isTeaching: true },
  { name: "Period 2", sortOrder: 2, startTime: "08:40", endTime: "09:35", isTeaching: true },
  { name: "Period 3", sortOrder: 3, startTime: "09:35", endTime: "10:30", isTeaching: true },
  { name: "Break", sortOrder: 4, startTime: "10:30", endTime: "11:00", isTeaching: false },
  { name: "Period 4", sortOrder: 5, startTime: "11:00", endTime: "11:55", isTeaching: true },
];
// Every weekday: 10A Maths (P1) and Physical Sciences (P3) with the Teacher; Maths in 10B (P2)
// and 11A (P4) with the HOD.
export const SLOT_PATTERN = [
  { class: "10A", subject: "Mathematics", teacherKey: "teacher", periodSort: 1 },
  { class: "10B", subject: "Mathematics", teacherKey: "hod", periodSort: 2 },
  { class: "10A", subject: "Physical Sciences", teacherKey: "teacher", periodSort: 3 },
  { class: "11A", subject: "Mathematics", teacherKey: "hod", periodSort: 5 },
] as const;

// Weekly topics, the same titles for both terms (weeks 1–9).
export const TOPICS: { subject: string; grade: string; titles: string[] }[] = [
  {
    subject: "Mathematics",
    grade: "Grade 10",
    titles: [
      "Algebraic expressions",
      "Exponents",
      "Number patterns",
      "Equations and inequalities",
      "Trigonometry",
      "Functions",
      "Euclidean geometry",
      "Statistics",
      "Revision",
    ],
  },
  {
    subject: "Physical Sciences",
    grade: "Grade 10",
    titles: [
      "Matter and materials",
      "States of matter",
      "The atom",
      "The periodic table",
      "Chemical bonding",
      "Transverse pulses",
      "Electrostatics",
      "Electric circuits",
      "Revision",
    ],
  },
  {
    subject: "Mathematics",
    grade: "Grade 11",
    titles: [
      "Exponents and surds",
      "Equations and inequalities",
      "Number patterns",
      "Analytical geometry",
      "Functions",
      "Trigonometry",
      "Measurement",
      "Probability",
      "Revision",
    ],
  },
];

// Learners (no login except Sipho, the demo learner). Place in the class sets their early-warning
// pattern: Lerato red (often absent, work missing), Sipho amber (work missing), the rest green.
export const LEARNERS = [
  { first: "Sipho", last: "Ndlovu", class: "10A", pattern: "amber", accountKey: "learner" },
  { first: "Lerato", last: "Khumalo", class: "10A", pattern: "red" },
  { first: "Ayanda", last: "Dube", class: "10A", pattern: "green" },
  { first: "Kagiso", last: "Molefe", class: "10A", pattern: "green" },
  { first: "Naledi", last: "Mokoena", class: "10A", pattern: "green" },
  { first: "Bongani", last: "Sithole", class: "10A", pattern: "green" },
  { first: "Zanele", last: "Mthembu", class: "10A", pattern: "green" },
  { first: "Thabo", last: "Radebe", class: "10A", pattern: "green" },
  { first: "Palesa", last: "Nhlapo", class: "10B", pattern: "green" },
  { first: "Mandla", last: "Shabalala", class: "10B", pattern: "green" },
  { first: "Refilwe", last: "Maseko", class: "10B", pattern: "green" },
  { first: "Lwazi", last: "Ngcobo", class: "11A", pattern: "green" },
  { first: "Nandi", last: "Cele", class: "11A", pattern: "green" },
  { first: "Tumelo", last: "Phiri", class: "11A", pattern: "green" },
] as const;
const admission = (i: number) => `RHS-${String(i + 1).padStart(3, "0")}`;

// By date, never by run (as in seed-plan.ts): absent every 3rd weekday (~33%: red); missed
// Mathematics work every 4th weekday over the risk window (4–5 pieces: red) or every 8th (2–3:
// amber).
const ABSENT_EVERY = { red: 3 } as Record<string, number>;
const MISSED_WORK_EVERY = { red: 4, amber: 8 } as Record<string, number>;
const every = (n: number | undefined, date: string) => !!n && weekdayNumber(date) % n === 0;

export function buildRiversideEarlyWarning(now = new Date()) {
  const days = earlyWarningDays(now);
  const workDays = earlyWarningDays(now, RISK_WINDOW_DAYS - 1);
  const inClass = LEARNERS.map((l, i) => ({ ...l, admissionNumber: admission(i) })).filter(
    (l) => l.class === "10A",
  );
  return {
    days,
    attendance: inClass.flatMap((l) =>
      days.map((date) => ({
        admissionNumber: l.admissionNumber,
        date,
        status: every(ABSENT_EVERY[l.pattern], date) ? ("absent" as const) : ("present" as const),
      })),
    ),
    missedWork: inClass.flatMap((l) =>
      workDays
        .filter((date) => every(MISSED_WORK_EVERY[l.pattern], date))
        .map((date) => ({ admissionNumber: l.admissionNumber, dueDate: date })),
    ),
  };
}

/** The next two weekdays after `now` (school time), for the Teacher's meeting slots. */
export function nextWeekdays(now = new Date(), count = 2) {
  const dates: string[] = [];
  let d = localDate(TIMEZONE, now);
  while (dates.length < count) {
    d = addDays(d, 1);
    const wd = new Date(`${d}T00:00:00.000Z`).getUTCDay();
    if (wd >= 1 && wd <= 5) dates.push(d);
  }
  return dates;
}

export const SLOT_TIMES = [
  ["14:00", "14:15"],
  ["14:15", "14:30"],
  ["14:30", "14:45"],
] as const;

export const NOTICE = {
  title: "Grade 10 parents' evening",
  body: "Grade 10 parents are invited to meet their children's teachers on Thursday at 18:00 in the school hall. Please confirm you have read this notice.",
  audience: "parents" as const,
  grade: "Grade 10",
};
export const CONSENT = {
  title: "Grade 10 science centre excursion",
  body: "Grade 10 will visit the science centre on a school day later this term. The bus leaves at 08:00 and returns by 14:00, and there is no cost. Please say whether your child may attend.",
  grade: "Grade 10",
};
export const REFERRAL = {
  learner: "Lerato",
  reason:
    "Lerato has been absent on several days in the last two weeks and has not handed in Mathematics homework. Please follow up with the family and support her to catch up.",
  entry: "Spoke to Lerato after class; she says she has been helping at home in the mornings.",
};

/**
 * Write Riverside High School into `db` (the dev database from `pnpm db:seed`; the test database
 * from tests/integration/riverside.test.ts). Returns what it created this run and the school's
 * totals.
 */
export async function seedRiverside(
  db: PrismaClient,
  { now = new Date(), passwordHash }: { now?: Date; passwordHash: string },
) {
  return db.$transaction(
    async (tx) => {
      const created: Record<string, number> = {};

      // ── School (only our own) ──
      let school = await tx.school.findUnique({ where: { slug: RIVERSIDE_SCHOOL.slug } });
      if (school && school.metadata !== RIVERSIDE_MARKER) {
        throw new Error(
          `A school with slug "${RIVERSIDE_SCHOOL.slug}" exists but was not created by the seed. Refusing to touch it.`,
        );
      }
      if (!school) {
        school = await tx.school.create({
          data: { ...RIVERSIDE_SCHOOL, metadata: RIVERSIDE_MARKER },
        });
        created.School = 1;
      }
      const schoolId = school.id;

      // ── Accounts and memberships ──
      created.User = (
        await tx.user.createMany({
          data: RIVERSIDE_ACCOUNTS.map((a) => ({
            name: a.name,
            email: a.email,
            emailVerified: true,
            username: "username" in a ? a.username : null,
            displayUsername: "username" in a ? a.username : null,
          })),
          skipDuplicates: true,
        })
      ).count;
      const users = await tx.user.findMany({
        where: { email: { in: RIVERSIDE_ACCOUNTS.map((a) => a.email) } },
        select: { id: true, email: true },
      });
      const userOf = new Map(users.map((u) => [u.email, u.id]));
      const withAccount = new Set(
        (
          await tx.account.findMany({
            where: { userId: { in: users.map((u) => u.id) }, providerId: "credential" },
            select: { userId: true },
          })
        ).map((a) => a.userId),
      );
      created.Account = (
        await tx.account.createMany({
          data: users
            .filter((u) => !withAccount.has(u.id))
            .map((u) => ({
              userId: u.id,
              providerId: "credential",
              accountId: u.id,
              password: passwordHash,
            })),
        })
      ).count;
      created.Membership = (
        await tx.membership.createMany({
          data: RIVERSIDE_ACCOUNTS.map((a) => ({
            schoolId,
            userId: userOf.get(a.email)!,
            role: a.role,
          })),
          skipDuplicates: true,
        })
      ).count;
      const memberships = await tx.membership.findMany({
        where: { schoolId },
        select: { id: true, userId: true },
      });
      const byUser = new Map(memberships.map((m) => [m.userId, m.id]));
      const member = new Map(
        RIVERSIDE_ACCOUNTS.map((a) => [a.key as string, byUser.get(userOf.get(a.email)!)!]),
      );

      // ── Structure ──
      created.Grade = (
        await tx.grade.createMany({
          data: GRADES.map((g) => ({ ...g, schoolId })),
          skipDuplicates: true,
        })
      ).count;
      const gradeId = new Map(
        (await tx.grade.findMany({ where: { schoolId } })).map((g) => [g.name, g.id]),
      );
      created.Department = (
        await tx.department.createMany({
          data: DEPARTMENTS.map((d) => ({
            schoolId,
            name: d.name,
            hodMembershipId: d.hodKey ? member.get(d.hodKey) : null,
          })),
          skipDuplicates: true,
        })
      ).count;
      const departmentId = new Map(
        (await tx.department.findMany({ where: { schoolId } })).map((d) => [d.name, d.id]),
      );
      created.Subject = (
        await tx.subject.createMany({
          data: SUBJECTS.map((s) => ({
            schoolId,
            name: s.name,
            code: s.code,
            departmentId: departmentId.get(s.department)!,
          })),
          skipDuplicates: true,
        })
      ).count;
      const subjectId = new Map(
        (await tx.subject.findMany({ where: { schoolId } })).map((s) => [s.name, s.id]),
      );
      created.Class = (
        await tx.class.createMany({
          data: CLASSES.map((c) => ({
            schoolId,
            name: c.name,
            academicYear: ACADEMIC_YEAR,
            gradeId: gradeId.get(c.grade)!,
            registerTeacherMembershipId: c.name === "10A" ? member.get("teacher") : null,
          })),
          skipDuplicates: true,
        })
      ).count;
      const classId = new Map(
        (await tx.class.findMany({ where: { schoolId, academicYear: ACADEMIC_YEAR } })).map((c) => [
          c.name,
          c.id,
        ]),
      );
      created.ClassSubject = (
        await tx.classSubject.createMany({
          data: CLASS_SUBJECTS.map((cs) => ({
            schoolId,
            classId: classId.get(cs.class)!,
            subjectId: subjectId.get(cs.subject)!,
            teacherMembershipId: cs.teacherKey ? member.get(cs.teacherKey)! : null,
          })),
          skipDuplicates: true,
        })
      ).count;
      const classSubjectId = new Map(
        (await tx.classSubject.findMany({ where: { schoolId } })).map((c) => [
          `${c.classId}|${c.subjectId}`,
          c.id,
        ]),
      );

      // ── Terms, periods, timetable, curriculum topics ──
      created.Term = (
        await tx.term.createMany({
          data: TERMS.map((t) => ({
            ...t,
            schoolId,
            startDate: new Date(t.startDate),
            endDate: new Date(t.endDate),
          })),
          skipDuplicates: true,
        })
      ).count;
      const terms = await tx.term.findMany({ where: { schoolId } });
      created.TimetablePeriod = (
        await tx.timetablePeriod.createMany({
          data: PERIODS.map((p) => ({ ...p, schoolId })),
          skipDuplicates: true,
        })
      ).count;
      const periodId = new Map(
        (await tx.timetablePeriod.findMany({ where: { schoolId } })).map((p) => [
          p.sortOrder,
          p.id,
        ]),
      );
      created.TimetableSlot = (
        await tx.timetableSlot.createMany({
          data: terms.flatMap((term) =>
            WEEKDAYS.flatMap((day) =>
              SLOT_PATTERN.map((s) => ({
                schoolId,
                termId: term.id,
                classId: classId.get(s.class)!,
                subjectId: subjectId.get(s.subject)!,
                teacherMembershipId: member.get(s.teacherKey)!,
                periodId: periodId.get(s.periodSort)!,
                day,
              })),
            ),
          ),
          skipDuplicates: true,
        })
      ).count;
      created.CurriculumTopic = (
        await tx.curriculumTopic.createMany({
          data: terms.flatMap((term) =>
            TOPICS.flatMap((t) =>
              t.titles.map((title, w) => ({
                schoolId,
                termId: term.id,
                subjectId: subjectId.get(t.subject)!,
                gradeId: gradeId.get(t.grade)!,
                week: w + 1,
                title,
              })),
            ),
          ),
          skipDuplicates: true,
        })
      ).count;

      // ── Learners and the parent's link ──
      created.LearnerProfile = (
        await tx.learnerProfile.createMany({
          data: LEARNERS.map((l, i) => ({
            schoolId,
            classId: classId.get(l.class)!,
            firstName: l.first,
            lastName: l.last,
            admissionNumber: admission(i),
            membershipId: "accountKey" in l ? member.get(l.accountKey) : null,
          })),
          skipDuplicates: true,
        })
      ).count;
      const learnerId = new Map(
        (
          await tx.learnerProfile.findMany({
            where: { schoolId },
            select: { id: true, admissionNumber: true, firstName: true },
          })
        ).map((l) => [l.admissionNumber, l.id]),
      );
      const sipho = learnerId.get(admission(0))!;
      const lerato = learnerId.get(admission(1))!;
      created.GuardianLink = (
        await tx.guardianLink.createMany({
          data: [
            {
              schoolId,
              learnerId: sipho,
              parentMembershipId: member.get("parent")!,
              relationship: "Mother",
            },
          ],
          skipDuplicates: true,
        })
      ).count;

      // ── Early warning (10A, relative to today): registers and missed work ──
      const ew = buildRiversideEarlyWarning(now);
      const teacher = member.get("teacher")!;
      created.AttendanceRecord = (
        await tx.attendanceRecord.createMany({
          data: ew.attendance.map((a) => ({
            schoolId,
            learnerId: learnerId.get(a.admissionNumber)!,
            date: new Date(a.date),
            status: a.status,
            recordedByMembershipId: teacher,
          })),
          skipDuplicates: true,
        })
      ).count;
      const mathsId = classSubjectId.get(`${classId.get("10A")}|${subjectId.get("Mathematics")}`)!;
      const existingWork = new Set(
        (
          await tx.missedWork.findMany({
            where: { schoolId },
            select: { learnerId: true, dueDate: true },
          })
        ).map((w) => `${w.learnerId}|${w.dueDate.toISOString().slice(0, 10)}`),
      );
      created.MissedWork = (
        await tx.missedWork.createMany({
          data: ew.missedWork
            .filter((w) => !existingWork.has(`${learnerId.get(w.admissionNumber)}|${w.dueDate}`))
            .map((w) => ({
              schoolId,
              learnerId: learnerId.get(w.admissionNumber)!,
              classSubjectId: mathsId,
              title: "Maths homework",
              dueDate: new Date(w.dueDate),
              recordedByMembershipId: teacher,
            })),
        })
      ).count;

      // ── One active referral (Lerato), owned by the Teacher; only into a school with none ──
      created.Referral = 0;
      if (!(await tx.referral.count({ where: { schoolId } }))) {
        const referral = await tx.referral.create({
          data: {
            schoolId,
            learnerId: lerato,
            reason: REFERRAL.reason,
            ownerMembershipId: teacher,
            createdByMembershipId: teacher,
            dueDate: new Date(addDays(localDate(TIMEZONE, now), 14)),
          },
        });
        await tx.referralEntry.create({
          data: {
            schoolId,
            referralId: referral.id,
            kind: "action",
            body: REFERRAL.entry,
            authorMembershipId: teacher,
          },
        });
        created.Referral = 1;
        created.ReferralEntry = 1;
      }

      // ── One notice and one consent form for Grade 10 parents, from the Principal ──
      const principal = member.get("principal")!;
      created.Notice = 0;
      if (!(await tx.notice.count({ where: { schoolId } }))) {
        await tx.notice.create({
          data: {
            schoolId,
            title: NOTICE.title,
            body: NOTICE.body,
            audience: NOTICE.audience,
            gradeId: gradeId.get(NOTICE.grade)!,
            requiresAck: true,
            publishedAt: now,
            emailedAt: now, // demo data: never emailed by the dispatcher
            createdByMembershipId: principal,
          },
        });
        created.Notice = 1;
      }
      created.ConsentRequest = 0;
      if (!(await tx.consentRequest.count({ where: { schoolId } }))) {
        await tx.consentRequest.create({
          data: {
            schoolId,
            title: CONSENT.title,
            body: CONSENT.body,
            gradeId: gradeId.get(CONSENT.grade)!,
            publishedAt: now,
            createdByMembershipId: principal,
          },
        });
        created.ConsentRequest = 1;
      }

      // ── Open meeting slots for the Teacher on the next two weekdays ──
      const slotDates = nextWeekdays(now);
      created.ConsultationSlot = (
        await tx.consultationSlot.createMany({
          data: slotDates.flatMap((date) =>
            SLOT_TIMES.map(([startTime, endTime]) => ({
              schoolId,
              staffMembershipId: teacher,
              date: new Date(date),
              startTime,
              endTime,
              location: "Room 10A",
            })),
          ),
          skipDuplicates: true,
        })
      ).count;

      // ── Audit: one system row per record type actually created this run (G-17) ──
      const auditRows = Object.entries(created)
        .filter(([, count]) => count > 0)
        .map(([resourceType, count]) => ({
          schoolId,
          actorUserId: null,
          action: "seed.create",
          resourceType,
          meta: { count, actorRole: "system", system: "seed", fictional: true, demo: "riverside" },
        }));
      if (auditRows.length) await tx.auditLog.createMany({ data: auditRows });

      return { schoolId, created };
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}
