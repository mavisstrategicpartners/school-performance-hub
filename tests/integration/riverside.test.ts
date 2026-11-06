import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

import { selectSchool } from "@/server/auth/flows";
import type { SessionContext } from "@/server/auth/types";
import { listBookingOptions, listMySlots } from "@/server/db/appointment";
import { prisma } from "@/server/db/client";
import { listConsentRequestsToManage, listMyConsentRequests } from "@/server/db/consent";
import { listMyChildren } from "@/server/db/guardianLink";
import { getTodaysLessons, markLesson } from "@/server/db/lessonRecord";
import { getLearnerLessons } from "@/server/db/missedLesson";
import { listMyNotices, listNoticesToManage } from "@/server/db/notice";
import { listReferrals } from "@/server/db/referral";
import { getLearnerRisk, getRiskList } from "@/server/db/risk";

import {
  RIVERSIDE_ACCOUNTS,
  RIVERSIDE_PASSWORD,
  RIVERSIDE_SCHOOL,
  seedRiverside,
} from "../../prisma/riverside";
import { schoolWithAdmin, sessionFor, signInAs } from "../helpers/fixtures";

// The Riverside High School demo school, written by the real seed writer into sph_test, then used
// through the real sign-in and data layer as each demo account. Proves the presentation data works
// and that each role sees only what it should.

// Tuesday 10 Nov 2026, 10:00 in Johannesburg: inside the 2026 Term 4 the seed creates.
const NOW = new Date("2026-11-10T08:00:00Z");
type Key = (typeof RIVERSIDE_ACCOUNTS)[number]["key"];
const as = {} as Record<Key, SessionContext>;
let schoolId: string;

async function signInTo(identifier: string) {
  const headers = await signInAs(identifier, RIVERSIDE_PASSWORD);
  await selectSchool(await sessionFor(headers), schoolId, headers);
  return sessionFor(headers);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(RIVERSIDE_PASSWORD);
  ({ schoolId } = await seedRiverside(prisma, { now: NOW, passwordHash }));
  for (const a of RIVERSIDE_ACCOUNTS) {
    as[a.key] = await signInTo("username" in a ? a.username : a.email);
  }
});

describe("the Riverside demo seed", () => {
  it("is a public school of its own, and re-running it creates nothing", async () => {
    const school = await prisma.school.findUniqueOrThrow({ where: { id: schoolId } });
    expect(school).toMatchObject({ name: RIVERSIDE_SCHOOL.name, type: "PUBLIC" });
    const again = await seedRiverside(prisma, {
      now: NOW,
      passwordHash: await hashPassword(RIVERSIDE_PASSWORD),
    });
    expect(again.schoolId).toBe(schoolId);
    expect(Object.values(again.created).every((n) => n === 0)).toBe(true);
  });

  it("every account signs in with the demo password, each with its own role", () => {
    for (const a of RIVERSIDE_ACCOUNTS) expect(as[a.key].role).toBe(a.role);
  });

  it("the learner signs in by username and has no real email (G-03, G-09)", async () => {
    const learner = await prisma.user.findUniqueOrThrow({
      where: { username: "learner.riverside" },
    });
    expect(learner.email.endsWith(".internal")).toBe(true);
  });
});

describe("the Parent sees only their child", () => {
  it("one linked child: Sipho", async () => {
    const children = await listMyChildren(as.parent);
    expect(children.map((c) => `${c.firstName} ${c.lastName} (${c.class.name})`)).toEqual([
      "Sipho Ndlovu (10A)",
    ]);
  });

  it("the Grade 10 notice and consent form, for Sipho only", async () => {
    expect((await listMyNotices(as.parent)).map((n) => n.title)).toEqual([
      "Grade 10 parents' evening",
    ]);
    const [form] = await listMyConsentRequests(as.parent);
    expect(form.children.map((c) => [c.name, c.current])).toEqual([["Sipho Ndlovu", null]]);
  });

  it("the Teacher's open meeting slots on the next two weekdays", async () => {
    const [sipho] = await listBookingOptions(as.parent, NOW);
    expect(sipho.teachers).toEqual([
      expect.objectContaining({
        name: "Themba Zulu",
        subjects: ["Mathematics", "Physical Sciences"],
      }),
    ]);
    expect(sipho.teachers[0].slots.map((s) => `${s.date} ${s.startTime}`)).toEqual([
      "2026-11-11 14:00",
      "2026-11-11 14:15",
      "2026-11-11 14:30",
      "2026-11-12 14:00",
      "2026-11-12 14:15",
      "2026-11-12 14:30",
    ]);
  });

  it("no risk list, no referrals, no other child", async () => {
    await expect(getRiskList(as.parent, {}, NOW)).rejects.toThrow(/FORBIDDEN/);
    await expect(listReferrals(as.parent, {}, NOW)).rejects.toThrow(/FORBIDDEN/);
    const lerato = await prisma.learnerProfile.findFirstOrThrow({
      where: { schoolId, firstName: "Lerato" },
    });
    await expect(getLearnerRisk(as.parent, lerato.id, NOW)).rejects.toThrow(/FORBIDDEN/);
  });
});

describe("the Teacher sees only their class", () => {
  it("risk list: 10A only, with a red, an amber and green learners, and their reasons", async () => {
    const { classes, learners } = await getRiskList(as.teacher, {}, NOW);
    expect(classes.map((c) => c.name)).toEqual(["10A"]);
    expect(learners).toHaveLength(8);
    const [first, second, ...rest] = learners;
    expect(first).toMatchObject({ name: "Lerato Khumalo", risk: "red" });
    expect(first.reasons.join(" ")).toMatch(/Absent .* school days/);
    expect(second).toMatchObject({ name: "Sipho Ndlovu", risk: "amber" });
    expect(second.reasons.join(" ")).toMatch(/pieces of work not handed in/);
    expect(rest.every((l) => l.risk === "green")).toBe(true);
    const tenB = await prisma.class.findFirstOrThrow({ where: { schoolId, name: "10B" } });
    await expect(getRiskList(as.teacher, { classId: tenB.id }, NOW)).rejects.toThrow(/FORBIDDEN/);
  });

  it("today's lessons with this week's topics, and can mark one", async () => {
    const today = await getTodaysLessons(as.teacher, NOW);
    expect(today.term?.name).toBe("Term 4");
    expect(today.lessons.map((l) => `${l.class.name} ${l.subject.name}`)).toEqual([
      "10A Mathematics",
      "10A Physical Sciences",
    ]);
    const maths = today.lessons[0];
    expect(maths.topics.length).toBeGreaterThan(0);
    const record = await markLesson(
      as.teacher,
      { slotId: maths.id, status: "done", topicId: maths.topics[0].id },
      NOW,
    );
    expect(record.status).toBe("done");
  });

  it("the active referral on Lerato, owned by them; their own meeting slots", async () => {
    const { referrals } = await listReferrals(as.teacher, {}, NOW);
    expect(referrals).toEqual([
      expect.objectContaining({
        learnerName: "Lerato Khumalo",
        status: "open",
        overdue: false,
        mine: true,
      }),
    ]);
    expect((await listMySlots(as.teacher, NOW)).slots).toHaveLength(6);
  });

  it("no school setup or publishing", async () => {
    await expect(listNoticesToManage(as.teacher)).rejects.toThrow(/FORBIDDEN/);
    await expect(listConsentRequestsToManage(as.teacher)).rejects.toThrow(/FORBIDDEN/);
  });
});

describe("the other roles", () => {
  it("the HOD sees their department's classes; the Principal every class", async () => {
    const names = async (s: SessionContext) =>
      (await getRiskList(s, {}, NOW)).classes.map((c) => c.name);
    expect(await names(as.hod)).toEqual(["10A", "10B", "11A"]);
    expect(await names(as.principal)).toEqual(["10A", "10B", "11A"]);
  });

  it("the Admin sees school setup (notices, consent) but no learner data", async () => {
    expect((await listNoticesToManage(as.admin)).notices).toHaveLength(1);
    const { requests } = await listConsentRequestsToManage(as.admin);
    expect(requests[0]).toMatchObject({ learners: 11, noAnswer: 11 }); // Grade 10: 10A and 10B;
    await expect(getRiskList(as.admin, {}, NOW)).rejects.toThrow(/FORBIDDEN/);
    await expect(listReferrals(as.admin, {}, NOW)).rejects.toThrow(/FORBIDDEN/);
  });

  it("the Learner sees their own class's lessons, and not the parents' notice", async () => {
    const view = await getLearnerLessons(as.learner, NOW);
    expect(view.lessons.map((l) => l.subjectName)).toEqual(["Mathematics", "Physical Sciences"]);
    expect(await listMyNotices(as.learner)).toEqual([]);
  });

  it("another school can't reach Riverside's data", async () => {
    const other = await schoolWithAdmin("RS-Other");
    const sipho = await prisma.learnerProfile.findFirstOrThrow({
      where: { schoolId, firstName: "Sipho" },
    });
    await expect(getLearnerRisk(other.session, sipho.id, NOW)).rejects.toThrow(
      /FORBIDDEN|NOT_FOUND/,
    );
    expect((await listNoticesToManage(other.session)).notices).toEqual([]);
  });
});
