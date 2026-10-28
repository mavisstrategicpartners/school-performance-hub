import { describe, expect, it } from "vitest";

import { dbDate, mondayOf, termWeek } from "@/lib/dates";
import { alertOf, paceOf, paceSummary, weeksBehind } from "@/server/services/pacing";

describe("weeksBehind and the HOD alert", () => {
  // One topic a week for weeks 1–5, two in week 3.
  const plannedWeeks = [1, 2, 3, 3, 4, 5];

  it.each([
    // done, week → weeks behind, alert
    [0, 1, 0, "green"], // week 1: nothing is due yet
    [0, 2, 1, "amber"],
    [1, 2, 0, "green"],
    [0, 3, 2, "red"],
    [1, 3, 1, "amber"],
    [2, 4, 1, "amber"], // week 3's two topics outstanding: one week
    [1, 4, 2, "red"],
    [0, 5, 4, "red"],
    [6, 5, 0, "green"], // ahead
  ] as const)("%i done in week %i → %i behind, %s", (done, week, behind, alert) => {
    expect(weeksBehind({ done, plannedWeeks, week })).toBe(behind);
    expect(alertOf(weeksBehind({ done, plannedWeeks, week }))).toBe(alert);
  });

  it("a week with no topics still counts while earlier topics are outstanding", () => {
    expect(weeksBehind({ done: 0, plannedWeeks: [1], week: 4 })).toBe(3);
    expect(weeksBehind({ done: 0, plannedWeeks: [], week: 4 })).toBe(0);
  });

  it("is behind exactly when paceOf() says Behind", () => {
    for (let week = 1; week <= 6; week++) {
      for (let done = 0; done <= plannedWeeks.length; done++) {
        const byLastWeek = plannedWeeks.filter((w) => w < week).length;
        const byThisWeek = plannedWeeks.filter((w) => w <= week).length;
        const behind = paceOf({ done, byLastWeek, byThisWeek }) === "behind";
        expect(weeksBehind({ done, plannedWeeks, week }) > 0).toBe(behind);
      }
    }
  });

  it("says it in words", () => {
    expect(paceSummary("behind", 1)).toBe("1 week behind");
    expect(paceSummary("behind", 3)).toBe("3 weeks behind");
    expect(paceSummary("ahead", 0)).toBe("Ahead");
  });
});

describe("paceOf", () => {
  it.each([
    // done, byLastWeek, byThisWeek → pace
    [0, 0, 0, "on_pace"],
    [0, 0, 1, "on_pace"], // this week's topic not done yet: not behind
    [1, 2, 3, "behind"],
    [2, 2, 3, "on_pace"],
    [3, 2, 3, "on_pace"],
    [4, 2, 3, "ahead"],
  ] as const)("%i done, %i by last week, %i by this week → %s", (done, last, now, pace) => {
    expect(paceOf({ done, byLastWeek: last, byThisWeek: now })).toBe(pace);
  });
});

describe("term weeks", () => {
  it("run Monday to Sunday, with week 1 the week the term starts in", () => {
    const start = dbDate("2026-10-13"); // a Tuesday
    expect(mondayOf("2026-10-13")).toBe("2026-10-12");
    expect(mondayOf("2026-10-18")).toBe("2026-10-12"); // Sunday
    expect(termWeek(start, "2026-10-13")).toBe(1);
    expect(termWeek(start, "2026-10-18")).toBe(1);
    expect(termWeek(start, "2026-10-19")).toBe(2);
    expect(termWeek(start, "2026-10-27")).toBe(3);
  });
});
