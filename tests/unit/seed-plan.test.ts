import { describe, expect, it } from "vitest";

import {
  CLASSES,
  GRADES,
  INTEGRATION_REGISTER,
  PERIODS,
  PLATFORM_ADMIN,
  SUBJECTS,
  buildSeedPlan,
} from "../../prisma/seed-plan";

const plan = buildSeedPlan();

describe("seed plan (fictional)", () => {
  it("has the agreed shape", () => {
    const byRole = (role: string) => plan.staff.filter((s) => s.role === role).length;
    expect(plan.staff).toHaveLength(20);
    expect({
      principal: byRole("principal"),
      admin: byRole("admin"),
      hod: byRole("hod"),
      teacher: byRole("teacher"),
    }).toEqual({
      principal: 1,
      admin: 1,
      hod: 2,
      teacher: 16,
    });
    expect(GRADES).toHaveLength(6);
    expect(CLASSES).toHaveLength(6);
    expect(plan.learners).toHaveLength(150);
    expect(plan.parents).toHaveLength(120);
    expect(plan.guardianLinks).toHaveLength(150);
  });

  it("fills every teaching period for every class, every day (one term)", () => {
    const teaching = PERIODS.filter((p) => p.isTeaching).length;
    expect(plan.slots).toHaveLength(CLASSES.length * 5 * teaching);
    expect(
      plan.slots.some((s) => !PERIODS.find((p) => p.sortOrder === s.periodSort)?.isTeaching),
    ).toBe(false);
  });

  it("never double-books a class or a teacher", () => {
    const classKeys = new Set(plan.slots.map((s) => `${s.day}|${s.periodSort}|${s.class}`));
    const teacherKeys = new Set(plan.slots.map((s) => `${s.day}|${s.periodSort}|${s.teacherKey}`));
    expect(classKeys.size).toBe(plan.slots.length);
    expect(teacherKeys.size).toBe(plan.slots.length);
  });

  it("only schedules subjects assigned to the class, with the assigned teacher", () => {
    const assigned = new Set(
      plan.classSubjects.map((c) => `${c.class}|${c.subject}|${c.teacherKey}`),
    );
    expect(plan.slots.every((s) => assigned.has(`${s.class}|${s.subject}|${s.teacherKey}`))).toBe(
      true,
    );
    expect(plan.classSubjects).toHaveLength(CLASSES.length * SUBJECTS.length);
  });

  it("gives every learner a guardian and a unique username", () => {
    const linked = new Set(plan.guardianLinks.map((g) => g.admissionNumber));
    expect(plan.learners.every((l) => linked.has(l.admissionNumber))).toBe(true);
    expect(new Set(plan.learners.map((l) => l.username)).size).toBe(150);
    expect(new Set(plan.learners.map((l) => l.admissionNumber)).size).toBe(150);
  });

  it("uses only reserved, undeliverable or test domains (G-09, fictional data)", () => {
    expect(plan.learners.every((l) => l.email.endsWith(".internal"))).toBe(true);
    expect(
      [...plan.staff, ...plan.parents].every((p) => p.email.endsWith("@umthombo-high.test")),
    ).toBe(true);
  });

  it("leaves a relief pool of teachers with no lessons", () => {
    const teaching = new Set(plan.slots.map((s) => s.teacherKey));
    const pool = plan.staff.filter((s) => s.role === "teacher" && !teaching.has(s.key));
    expect(pool.length).toBe(4);
  });
});

describe("seed plan: platform (dev only)", () => {
  it("still creates its own dev system admin, separate from the bootstrap script", () => {
    expect(PLATFORM_ADMIN.email).toBe("platform@umthombo-high.test");
    expect(PLATFORM_ADMIN.email.endsWith(".test")).toBe(true);
    const staffEmails = new Set(plan.staff.map((s) => s.email));
    expect(staffEmails.has(PLATFORM_ADMIN.email)).toBe(false); // no school membership
  });

  it("plans the three example register rows, all pending or proposed", () => {
    expect(INTEGRATION_REGISTER.map((i) => [i.name, i.category, i.status])).toEqual([
      ["SA-SAMS", "Learner records", "pending"],
      ["d6 Connect", "Communication", "proposed"],
      ["Snapplify", "LTSM", "proposed"],
    ]);
  });
});
