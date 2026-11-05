import { describe, expect, it } from "vitest";

import { addDays, localDate } from "@/lib/dates";
import { RISK_WINDOW_DAYS, riskOf } from "@/server/services/risk";

import {
  CLASSES,
  CURRICULUM,
  DEMO_PACING_NOTES,
  DEMO_TERM,
  EARLY_WARNING_DAYS,
  DEPARTMENTS,
  GRADES,
  INTEGRATION_REGISTER,
  PERIODS,
  PLATFORM_ADMIN,
  SUBJECTS,
  TERM,
  buildCurriculumPlan,
  buildEarlyWarningPlan,
  buildSeedPlan,
  earlyWarningDays,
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

describe("seed plan: curriculum (demo term)", () => {
  const { topics, records } = buildCurriculumPlan(plan);

  it("covers today's demo date with a term that is separate from Term 1 2027", () => {
    expect(DEMO_TERM.startDate <= "2026-10-27" && "2026-10-27" <= DEMO_TERM.endDate).toBe(true);
    expect(DEMO_TERM.endDate < TERM.startDate).toBe(true);
  });

  it("plans six weekly topics for every subject in every grade, none duplicated", () => {
    expect(topics).toHaveLength(GRADES.length * SUBJECTS.length * 6);
    expect(new Set(topics.map((t) => `${t.grade}|${t.subject}|${t.title}`)).size).toBe(
      topics.length,
    );
    expect(SUBJECTS.every((s) => CURRICULUM[s.name])).toBe(true);
  });

  it("only records lessons that are on the timetable, before the demo week, once each", () => {
    const onTimetable = new Set(
      plan.slots.map((s) => `${s.class}|${s.subject}|${s.day}|${s.periodSort}|${s.teacherKey}`),
    );
    expect(
      records.every((r) =>
        onTimetable.has(`${r.class}|${r.subject}|${r.day}|${r.periodSort}|${r.teacherKey}`),
      ),
    ).toBe(true);
    expect(records.every((r) => r.date >= DEMO_TERM.startDate && r.date <= "2026-10-23")).toBe(
      true,
    );
    const keys = records.map((r) => `${r.class}|${r.day}|${r.periodSort}|${r.date}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives not-done lessons a reason and a later recovery date", () => {
    const missed = records.filter((r) => r.status === "not_done");
    expect(missed.length).toBeGreaterThan(0);
    expect(missed.every((r) => r.reason && r.recoveryDate > r.date)).toBe(true);
  });

  it("seeds a pacing thread on a red class: the department's HOD asks, its teacher responds", () => {
    const [comment, response] = DEMO_PACING_NOTES;
    const subject = SUBJECTS.find((s) => s.name === comment.subject)!;
    const hodKey = DEPARTMENTS.find((d) => d.name === subject.department)!.hodKey;
    const teacherKey = plan.classSubjects.find(
      (c) => c.class === comment.class && c.subject === comment.subject,
    )!.teacherKey;
    expect([comment.kind, comment.authorKey]).toEqual(["comment", hodKey]);
    expect([response.kind, response.authorKey]).toEqual(["response", teacherKey]);
    expect([response.class, response.subject]).toEqual([comment.class, comment.subject]);
    expect(response.createdAt > comment.createdAt).toBe(true);
    // Nothing done for that class and subject, so it is red in week 3.
    expect(
      records.filter(
        (r) => r.class === comment.class && r.subject === comment.subject && r.status === "done",
      ),
    ).toEqual([]);
  });
});

describe("seed plan: learner early warning (relative to the run date)", () => {
  // A week of run dates, 11:00 in Johannesburg, including a weekend.
  const runs = Array.from(
    { length: 7 },
    (_, i) => new Date(Date.UTC(2026, 10, 9 + i, 9)), // Mon 9 Nov – Sun 15 Nov 2026
  );
  const todayOf = (now: Date) => localDate("Africa/Johannesburg", now);
  // What the risk list sees on the run date: every planned mark, and missed work due in its window.
  const factsOf = (
    ew: ReturnType<typeof buildEarlyWarningPlan>,
    admissionNumber: string,
    now: Date,
  ) => {
    const marks = ew.attendance.filter((a) => a.admissionNumber === admissionNumber);
    const count = (s: string) => marks.filter((m) => m.status === s).length;
    const from = addDays(todayOf(now), -(RISK_WINDOW_DAYS - 1));
    return {
      present: count("present"),
      late: count("late"),
      absent: count("absent"),
      missedWork: ew.missedWork.filter(
        (w) => w.admissionNumber === admissionNumber && w.dueDate >= from,
      ).length,
    };
  };

  it(`takes a register on the 10 weekdays of the ${EARLY_WARNING_DAYS} days up to yesterday`, () => {
    for (const now of runs) {
      const { days, attendance } = buildEarlyWarningPlan(plan, now);
      expect(days).toHaveLength(10);
      expect(days.at(-1)! < todayOf(now)).toBe(true);
      expect(days[0] >= addDays(todayOf(now), -EARLY_WARNING_DAYS)).toBe(true);
      expect(attendance).toHaveLength(plan.learners.length * days.length);
      expect(new Set(attendance.map((a) => `${a.admissionNumber}|${a.date}`)).size).toBe(
        attendance.length,
      );
    }
  });

  it("uses the school's date: just after midnight there, yesterday is the day before", () => {
    // 22:30 UTC on Sunday 1 Mar 2027 is 00:30 on Monday 2 Mar in Johannesburg.
    expect(earlyWarningDays(new Date("2027-03-01T22:30:00Z")).at(-1)).toBe("2027-03-01");
  });

  it("gives every class red, amber and green learners, whatever day it runs", () => {
    for (const now of runs) {
      const ew = buildEarlyWarningPlan(plan, now);
      for (const c of CLASSES) {
        const levels = new Set(
          plan.learners
            .filter((l) => l.class === c.name)
            .map((l) => riskOf(factsOf(ew, l.admissionNumber, now)).risk),
        );
        expect([...levels].sort()).toEqual(["amber", "green", "red"]);
      }
    }
  });

  it("a later run plans the same marks and work for the days they share (no contradictions)", () => {
    const [a, b] = [buildEarlyWarningPlan(plan, runs[0]), buildEarlyWarningPlan(plan, runs[3])];
    const marks = (ew: typeof a) =>
      new Map(ew.attendance.map((m) => [`${m.admissionNumber}|${m.date}`, m.status]));
    const [ma, mb] = [marks(a), marks(b)];
    const shared = [...ma.keys()].filter((k) => mb.has(k));
    expect(shared.length).toBeGreaterThan(0);
    expect(shared.every((k) => ma.get(k) === mb.get(k))).toBe(true);
    // Missed work in the dates both runs plan (b's first planned weekday to a's last).
    const [from, to] = [earlyWarningDays(runs[3], RISK_WINDOW_DAYS - 1)[0], a.days.at(-1)!];
    const work = (ew: typeof a) =>
      ew.missedWork
        .filter((w) => w.dueDate >= from && w.dueDate <= to)
        .map((w) => `${w.admissionNumber}|${w.dueDate}`);
    expect(work(a).length).toBeGreaterThan(0);
    expect(work(b)).toEqual(work(a));
  });

  it("refers a red learner, owned by a teacher of their class, already overdue", () => {
    for (const now of runs) {
      const ew = buildEarlyWarningPlan(plan, now);
      const r = ew.referral;
      const learner = plan.learners.filter((l) => l.class === r.class)[r.placeInClass];
      expect(riskOf(factsOf(ew, learner.admissionNumber, now)).risk).toBe("red");
      expect(
        plan.classSubjects.some((cs) => cs.class === r.class && cs.teacherKey === r.ownerKey),
      ).toBe(true);
      expect(r.dueDate < todayOf(now)).toBe(true);
      expect(r.dueDate > r.createdAt.slice(0, 10)).toBe(true);
      expect(r.entries.every((e) => e.createdAt > r.createdAt)).toBe(true);
    }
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
