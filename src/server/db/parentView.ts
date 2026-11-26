import "server-only";

import { dbDate, isoDate, localDate } from "@/lib/dates";
import { can } from "@/server/auth/permissions";
import type { SessionContext } from "@/server/auth/types";

import { learnerFacts, loadActor } from "./actor";
import { prisma } from "./client";
import { schoolToday } from "./lessonRecord";
import { ForbiddenError, tenant } from "./tenant";

// What a parent sees about their own linked children (mvp-plan week 10, closing the accountability
// loop's "parent visibility"; role matrix v1.0: a parent reads a linked child's profile, and their
// referrals' OUTCOME only).
//   attendance   this term's register counts (present, late, absent): learnerProfile.read
//   referrals    status, opened and closed dates, and the outcome once closed: referral.read
// Never: the referral's reason, its log (actions, evidence, parent contacts), its owner or source,
// risk levels or reasons, missed-lesson reports, or anything about another learner. The selects
// below load only the fields shown, so staff-only text never leaves the database.

/** The term running today, or else the latest term that has started (e.g. in the holidays). */
async function currentTerm(schoolId: string, today: string) {
  return prisma.term.findFirst({
    where: { schoolId, startDate: { lte: dbDate(today) } },
    orderBy: { startDate: "desc" },
    select: { id: true, name: true, academicYear: true, startDate: true, endDate: true },
  });
}

export async function getMyChildrenOverview(session: SessionContext, now = new Date()) {
  const { schoolId } = tenant(session);
  const actor = await loadActor(session);
  if (actor.kind === "platform" || actor.role !== "parent") {
    throw new ForbiddenError("parents only");
  }
  const today = await schoolToday(schoolId, now);
  const { timezone } = await prisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { timezone: true },
  });
  const term = await currentTerm(schoolId, today);
  const children = await prisma.learnerProfile.findMany({
    where: { schoolId, id: { in: [...actor.linkedLearnerIds] }, archivedAt: null },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      class: { select: { name: true } },
      referrals: {
        // Outcome only: no reason, log, owner or source.
        select: { id: true, status: true, createdAt: true, closedAt: true, outcome: true },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { firstName: "asc" },
  });

  return Promise.all(
    children.map(async (c) => {
      const facts = (await learnerFacts(schoolId, c.id))!;
      if (!can(actor, "read", { type: "learnerProfile", schoolId, ...facts })) {
        throw new ForbiddenError("read learnerProfile");
      }
      const readable = can(actor, "read", { type: "referral", schoolId, ...facts });
      const marks = term
        ? await prisma.attendanceRecord.groupBy({
            by: ["status"],
            where: {
              schoolId,
              learnerId: c.id,
              date: {
                gte: term.startDate,
                lte: dbDate(today < isoDate(term.endDate) ? today : isoDate(term.endDate)),
              },
            },
            _count: { _all: true },
          })
        : [];
      const count = (s: string) => marks.find((m) => m.status === s)?._count._all ?? 0;
      const attendance = {
        present: count("present"),
        late: count("late"),
        absent: count("absent"),
      };
      return {
        id: c.id,
        name: `${c.firstName} ${c.lastName}`,
        className: c.class.name,
        term: term ? `${term.name} ${term.academicYear}` : null,
        attendance: {
          ...attendance,
          days: attendance.present + attendance.late + attendance.absent,
        },
        // Ongoing support first, then the most recent.
        referrals: readable
          ? c.referrals
              .map((r) => ({
                id: r.id,
                status: r.status,
                openedOn: localDate(timezone, r.createdAt),
                closedOn: r.closedAt ? localDate(timezone, r.closedAt) : null,
                outcome: r.status === "closed" ? r.outcome : null,
              }))
              .sort((a, b) => Number(b.status === "open") - Number(a.status === "open"))
          : [],
      };
    }),
  );
}

export type ChildOverview = Awaited<ReturnType<typeof getMyChildrenOverview>>[number];
