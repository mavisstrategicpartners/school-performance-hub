// Seeds the fictional schools into the local DEVELOPMENT database: `pnpm db:seed`.
// Umthombo High School (below, the main development school) and Riverside High School (the
// presentation demo school, one account per role: prisma/riverside.ts).
//
// - Fictional only (prisma/seed-plan.ts). Never real learners or staff (POPIA).
// - Creates what is missing and never deletes or updates anything: re-running changes nothing.
// - Refuses to run against the test database (sph_test) or in production.
// - Only touches the school it created itself (marked in School.metadata); refuses any other school
//   that happens to use the same slug.
// - Audit: one system row per record type with the number created this run (actorUserId null,
//   meta.actorRole "system"). Per-row audit for ~700 bulk fixture rows would bury real activity;
//   this is the documented bypass approved for the seed (week 3).
// - Platform (dev only, G-23/G-25): the system admin platform@fictional.test and three example
//   integrations register rows, each created only if missing, with platform-scoped audit rows.
import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";

import { PrismaClient } from "../src/generated/prisma/client";

import { RIVERSIDE_PASSWORD, RIVERSIDE_SCHOOL, seedRiverside } from "./riverside";

import {
  CLASSES,
  DEMO_CONSENT_REQUEST,
  DEMO_NOTICES,
  DEMO_PACING_NOTES,
  DEMO_SLOT_STAFF,
  DEMO_SLOT_TIMES,
  DEMO_TERM,
  DEPARTMENTS,
  GRADES,
  INTEGRATION_REGISTER,
  PLATFORM_ADMIN,
  PERIODS,
  SEED_MARKER,
  SEED_SCHOOL,
  SUBJECTS,
  TERM,
  TERMS,
  buildCurriculumPlan,
  buildEarlyWarningPlan,
  buildSeedPlan,
  demoSlotDates,
} from "./seed-plan";

// Dev-only password for every seeded account (documented in README). Fictional accounts only.
export const SEED_PASSWORD = "Seed-Umthombo-2027!";

const url = process.env.DATABASE_URL ?? "";
if (!url) throw new Error("DATABASE_URL is not set.");
if (/\/sph_test(\?|$)/.test(url)) {
  console.error(
    "Refusing to seed the test database (sph_test). The seed is for the dev database only.",
  );
  process.exit(1);
}
if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed in production.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const plan = buildSeedPlan();
const curriculum = buildCurriculumPlan(plan);
const earlyWarning = buildEarlyWarningPlan(plan);
const passwordHash = await hashPassword(SEED_PASSWORD);
const created: Record<string, number> = {};

const result = await prisma.$transaction(
  async (tx) => {
    // ── School (only our own) ──
    let school = await tx.school.findUnique({ where: { slug: SEED_SCHOOL.slug } });
    if (school && school.metadata !== SEED_MARKER) {
      throw new Error(
        `A school with slug "${SEED_SCHOOL.slug}" exists but was not created by the seed. Refusing to touch it.`,
      );
    }
    if (!school) {
      school = await tx.school.create({ data: { ...SEED_SCHOOL, metadata: SEED_MARKER } });
      created.School = 1;
    }
    const schoolId = school.id;

    // ── Users + credential accounts (global auth tables) ──
    const people = [...plan.staff, ...plan.parents, ...plan.learnerPeople];
    created.User = (
      await tx.user.createMany({
        data: people.map((p) => ({
          name: p.name,
          email: p.email,
          emailVerified: true,
          username: p.username ?? null,
          displayUsername: p.username ?? null,
        })),
        skipDuplicates: true,
      })
    ).count;
    const users = await tx.user.findMany({
      where: { email: { in: people.map((p) => p.email) } },
      select: { id: true, email: true },
    });
    const userId = new Map(users.map((u) => [u.email, u.id]));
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

    // ── Memberships ──
    created.Membership = (
      await tx.membership.createMany({
        data: people.map((p) => ({ schoolId, userId: userId.get(p.email)!, role: p.role })),
        skipDuplicates: true,
      })
    ).count;
    const memberships = await tx.membership.findMany({
      where: { schoolId },
      select: { id: true, userId: true },
    });
    const membershipByUser = new Map(memberships.map((m) => [m.userId, m.id]));
    const staffKeyToMembership = new Map(
      plan.staff.map((s) => [s.key, membershipByUser.get(userId.get(s.email)!)!]),
    );
    const membershipOfEmail = (email: string) => membershipByUser.get(userId.get(email)!)!;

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
          hodMembershipId: staffKeyToMembership.get(d.hodKey),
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
          academicYear: c.academicYear,
          gradeId: gradeId.get(c.grade)!,
        })),
        skipDuplicates: true,
      })
    ).count;
    const classId = new Map(
      (await tx.class.findMany({ where: { schoolId, academicYear: 2027 } })).map((c) => [
        c.name,
        c.id,
      ]),
    );

    created.ClassSubject = (
      await tx.classSubject.createMany({
        data: plan.classSubjects.map((cs) => ({
          schoolId,
          classId: classId.get(cs.class)!,
          subjectId: subjectId.get(cs.subject)!,
          teacherMembershipId: staffKeyToMembership.get(cs.teacherKey)!,
        })),
        skipDuplicates: true,
      })
    ).count;

    // ── Terms, periods, timetable (the same week in both terms) ──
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
    const termOf = (t: typeof TERM) =>
      tx.term.findFirstOrThrow({
        where: { schoolId, academicYear: t.academicYear, number: t.number },
      });
    const terms = await Promise.all(TERMS.map(termOf));
    const demoTerm = await termOf(DEMO_TERM);

    created.TimetablePeriod = (
      await tx.timetablePeriod.createMany({
        data: PERIODS.map((p) => ({ ...p, schoolId })),
        skipDuplicates: true,
      })
    ).count;
    const periodId = new Map(
      (await tx.timetablePeriod.findMany({ where: { schoolId } })).map((p) => [p.sortOrder, p.id]),
    );

    created.TimetableSlot = (
      await tx.timetableSlot.createMany({
        data: terms.flatMap((term) =>
          plan.slots.map((s) => ({
            schoolId,
            termId: term.id,
            classId: classId.get(s.class)!,
            subjectId: subjectId.get(s.subject)!,
            teacherMembershipId: staffKeyToMembership.get(s.teacherKey)!,
            periodId: periodId.get(s.periodSort)!,
            day: s.day,
          })),
        ),
        skipDuplicates: true,
      })
    ).count;

    // ── Curriculum (demo term): topics, and lesson records for weeks 1–2 ──
    created.CurriculumTopic = (
      await tx.curriculumTopic.createMany({
        data: curriculum.topics.map((t) => ({
          schoolId,
          termId: demoTerm.id,
          subjectId: subjectId.get(t.subject)!,
          gradeId: gradeId.get(t.grade)!,
          week: t.week,
          title: t.title,
        })),
        skipDuplicates: true,
      })
    ).count;
    const topicId = new Map(
      (await tx.curriculumTopic.findMany({ where: { schoolId, termId: demoTerm.id } })).map((t) => [
        `${t.subjectId}|${t.gradeId}|${t.week}`,
        t.id,
      ]),
    );
    const slotId = new Map(
      (await tx.timetableSlot.findMany({ where: { schoolId, termId: demoTerm.id } })).map((s) => [
        `${s.classId}|${s.day}|${s.periodId}`,
        s.id,
      ]),
    );
    created.LessonRecord = (
      await tx.lessonRecord.createMany({
        data: curriculum.records.map((r) => ({
          schoolId,
          slotId: slotId.get(`${classId.get(r.class)}|${r.day}|${periodId.get(r.periodSort)}`)!,
          date: new Date(r.date),
          recordedByMembershipId: staffKeyToMembership.get(r.teacherKey)!,
          ...(r.status === "done"
            ? {
                status: "done" as const,
                topicId: topicId.get(
                  `${subjectId.get(r.subject)}|${gradeId.get(r.grade)}|${r.topicWeek}`,
                ),
              }
            : {
                status: "not_done" as const,
                reason: r.reason,
                recoveryDate: new Date(r.recoveryDate),
              }),
        })),
        skipDuplicates: true,
      })
    ).count;

    // ── Pacing notes: one demo thread, only into a school that has none (notes have no natural
    // key to skip duplicates on) ──
    const classSubjectId = new Map(
      (await tx.classSubject.findMany({ where: { schoolId } })).map((c) => [
        `${c.classId}|${c.subjectId}`,
        c.id,
      ]),
    );
    created.PacingNote = (await tx.pacingNote.count({ where: { schoolId } }))
      ? 0
      : (
          await tx.pacingNote.createMany({
            data: DEMO_PACING_NOTES.map((n) => ({
              schoolId,
              classSubjectId: classSubjectId.get(
                `${classId.get(n.class)}|${subjectId.get(n.subject)}`,
              )!,
              termId: demoTerm.id,
              week: n.week,
              kind: n.kind,
              body: n.body,
              authorMembershipId: staffKeyToMembership.get(n.authorKey)!,
              createdAt: new Date(n.createdAt),
            })),
          })
        ).count;

    // ── Learners and guardians ──
    created.LearnerProfile = (
      await tx.learnerProfile.createMany({
        data: plan.learners.map((l) => ({
          schoolId,
          classId: classId.get(l.class)!,
          firstName: l.firstName,
          lastName: l.lastName,
          admissionNumber: l.admissionNumber,
          membershipId: membershipOfEmail(l.email),
        })),
        skipDuplicates: true,
      })
    ).count;
    const learnerId = new Map(
      (
        await tx.learnerProfile.findMany({
          where: { schoolId },
          select: { id: true, admissionNumber: true },
        })
      ).map((l) => [l.admissionNumber, l.id]),
    );

    created.GuardianLink = (
      await tx.guardianLink.createMany({
        data: plan.guardianLinks.map((g) => ({
          schoolId,
          learnerId: learnerId.get(g.admissionNumber)!,
          parentMembershipId: membershipOfEmail(g.parentEmail),
          relationship: g.relationship,
        })),
        skipDuplicates: true,
      })
    ).count;

    // ── Learner early warning, dated relative to today: registers, missed work and one overdue
    // referral (seed-plan.ts). Registers skip days already taken; missed work skips any already
    // logged for that learner, subject and due date. Patterns are by date, so later runs add the
    // new days at the same rates and never stack up. The referral goes only into a school with
    // none. ──
    created.AttendanceRecord = (
      await tx.attendanceRecord.createMany({
        data: earlyWarning.attendance.map((a) => ({
          schoolId,
          learnerId: learnerId.get(a.admissionNumber)!,
          date: new Date(a.date),
          status: a.status,
          recordedByMembershipId: staffKeyToMembership.get(a.teacherKey)!,
        })),
        skipDuplicates: true,
      })
    ).count;
    const workKey = (w: { learnerId: string; classSubjectId: string; dueDate: Date }) =>
      `${w.learnerId}|${w.classSubjectId}|${w.dueDate.toISOString().slice(0, 10)}`;
    const existingWork = new Set(
      (
        await tx.missedWork.findMany({
          where: { schoolId },
          select: { learnerId: true, classSubjectId: true, dueDate: true },
        })
      ).map(workKey),
    );
    created.MissedWork = (
      await tx.missedWork.createMany({
        data: earlyWarning.missedWork
          .map((w) => ({
            schoolId,
            learnerId: learnerId.get(w.admissionNumber)!,
            classSubjectId: classSubjectId.get(
              `${classId.get(w.class)}|${subjectId.get(w.subject)}`,
            )!,
            title: w.title,
            dueDate: new Date(w.dueDate),
            recordedByMembershipId: staffKeyToMembership.get(w.teacherKey)!,
          }))
          .filter((w) => !existingWork.has(workKey(w))),
      })
    ).count;
    created.Referral = 0;
    if (!(await tx.referral.count({ where: { schoolId } }))) {
      const r = earlyWarning.referral;
      const learner = plan.learners.filter((l) => l.class === r.class)[r.placeInClass];
      const owner = staffKeyToMembership.get(r.ownerKey)!;
      const referral = await tx.referral.create({
        data: {
          schoolId,
          learnerId: learnerId.get(learner.admissionNumber)!,
          reason: r.reason,
          ownerMembershipId: owner,
          dueDate: new Date(r.dueDate),
          createdByMembershipId: owner,
          createdAt: new Date(r.createdAt),
        },
      });
      await tx.referralEntry.createMany({
        data: r.entries.map((e) => ({
          schoolId,
          referralId: referral.id,
          kind: e.kind,
          body: e.body,
          authorMembershipId: owner,
          createdAt: new Date(e.createdAt),
        })),
      });
      created.Referral = 1;
      created.ReferralEntry = r.entries.length;
    }

    // ── Parent portal (week 9): demo notices and one consent form, from the Principal. Only into a
    // school with none of each (no natural key). ──
    const principalId = staffKeyToMembership.get("principal")!;
    const now = new Date();
    created.Notice = (await tx.notice.count({ where: { schoolId } }))
      ? 0
      : (
          await tx.notice.createMany({
            data: DEMO_NOTICES.map((n) => ({
              schoolId,
              title: n.title,
              body: n.body,
              audience: n.audience,
              gradeId: n.grade ? gradeId.get(n.grade)! : null,
              requiresAck: n.requiresAck,
              publishedAt: now,
              emailedAt: now, // demo data: never emailed by the dispatcher

              createdByMembershipId: principalId,
            })),
          })
        ).count;
    created.ConsentRequest = 0;
    if (!(await tx.consentRequest.count({ where: { schoolId } }))) {
      await tx.consentRequest.create({
        data: {
          schoolId,
          title: DEMO_CONSENT_REQUEST.title,
          body: DEMO_CONSENT_REQUEST.body,
          gradeId: gradeId.get(DEMO_CONSENT_REQUEST.grade)!,
          publishedAt: now,
          createdByMembershipId: principalId,
        },
      });
      created.ConsentRequest = 1;
    }

    // Meeting slots on the next two weekdays, only when the school has no upcoming slots.
    const slotDates = demoSlotDates(now);
    created.ConsultationSlot = (await tx.consultationSlot.count({
      where: { schoolId, archivedAt: null, date: { gte: new Date(slotDates[0]) } },
    }))
      ? 0
      : (
          await tx.consultationSlot.createMany({
            data: DEMO_SLOT_STAFF.flatMap((key) =>
              slotDates.flatMap((date) =>
                DEMO_SLOT_TIMES.map(([startTime, endTime]) => ({
                  schoolId,
                  staffMembershipId: staffKeyToMembership.get(key)!,
                  date: new Date(date),
                  startTime,
                  endTime,
                  location: "Staffroom",
                })),
              ),
            ),
            skipDuplicates: true,
          })
        ).count;

    // ── Audit: one system row per record type actually created this run ──
    const auditRows = Object.entries(created)
      .filter(([, count]) => count > 0)
      .map(([resourceType, count]) => ({
        schoolId,
        actorUserId: null,
        action: "seed.create",
        resourceType,
        meta: { count, actorRole: "system", system: "seed", fictional: true },
      }));
    if (auditRows.length) await tx.auditLog.createMany({ data: auditRows });

    const totals = {
      staff: await tx.membership.count({
        where: { schoolId, role: { in: ["principal", "admin", "hod", "teacher"] } },
      }),
      learners: await tx.learnerProfile.count({ where: { schoolId } }),
      parents: await tx.membership.count({ where: { schoolId, role: "parent" } }),
      guardianLinks: await tx.guardianLink.count({ where: { schoolId } }),
      timetableSlots: await tx.timetableSlot.count({ where: { schoolId } }),
      curriculumTopics: await tx.curriculumTopic.count({ where: { schoolId } }),
      lessonRecords: await tx.lessonRecord.count({ where: { schoolId } }),
      pacingNotes: await tx.pacingNote.count({ where: { schoolId } }),
      attendanceRecords: await tx.attendanceRecord.count({ where: { schoolId } }),
      missedWork: await tx.missedWork.count({ where: { schoolId } }),
      referrals: await tx.referral.count({ where: { schoolId } }),
      auditRowsWritten: auditRows.length,
    };
    return { schoolId, totals };
  },
  { timeout: 120_000, maxWait: 30_000 },
);

// ── Platform (dev only): the seed's system admin and the example integrations register ──
// Created only if missing; the audit rows are platform-scoped (schoolId null), one per record type.
const platform = await prisma.$transaction(async (tx) => {
  const made: Record<string, number> = {};
  let admin = await tx.user.findUnique({ where: { email: PLATFORM_ADMIN.email } });
  if (!admin) {
    admin = await tx.user.create({
      data: { ...PLATFORM_ADMIN, emailVerified: true, isSystemAdmin: true },
    });
    await tx.account.create({
      data: {
        userId: admin.id,
        providerId: "credential",
        accountId: admin.id,
        password: passwordHash,
      },
    });
    made.SystemAdmin = 1;
  }
  const active = new Set(
    (await tx.integration.findMany({ where: { archivedAt: null }, select: { name: true } })).map(
      (i) => i.name,
    ),
  );
  const missing = INTEGRATION_REGISTER.filter((i) => !active.has(i.name));
  if (missing.length) {
    made.Integration = (
      await tx.integration.createMany({
        data: missing.map((i) => ({
          ...i,
          notes: "Example entry from the dev seed. No connector exists.",
        })),
      })
    ).count;
  }
  const rows = Object.entries(made).map(([resourceType, count]) => ({
    scope: "platform",
    schoolId: null,
    actorUserId: null,
    action: "seed.create",
    resourceType,
    meta: { count, actorRole: "system", system: "seed", fictional: true },
  }));
  if (rows.length) await tx.auditLog.createMany({ data: rows });
  return { made, systemAdmin: admin.email, isSystemAdmin: admin.isSystemAdmin };
});

console.log(`Seed school: ${SEED_SCHOOL.name} (${result.schoolId})`);
console.log("Created this run:", JSON.stringify(created));
console.log("Totals in school:", JSON.stringify(result.totals));
console.log("Platform created this run:", JSON.stringify(platform.made));
console.log(`System admin: ${platform.systemAdmin} (isSystemAdmin=${platform.isSystemAdmin})`);

// ── Riverside High School: the second, presentation demo school (prisma/riverside.ts) ──
const riverside = await seedRiverside(prisma, {
  passwordHash: await hashPassword(RIVERSIDE_PASSWORD),
});
console.log(`Demo school: ${RIVERSIDE_SCHOOL.name} (${riverside.schoolId})`);
console.log("Created this run:", JSON.stringify(riverside.created));
await prisma.$disconnect();
