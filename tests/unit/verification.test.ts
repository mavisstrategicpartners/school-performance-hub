import { describe, expect, it } from "vitest";

import { localTime } from "@/lib/dates";
import {
  PATTERN_RULE,
  RESPONSE_WINDOW_HOURS,
  hasStarted,
  patternFlags,
  readyToDecide,
  responseDueAt,
} from "@/server/services/verification";

describe("hasStarted", () => {
  it("a lesson can be reported from its start time", () => {
    expect(hasStarted("08:45", "08:44")).toBe(false);
    expect(hasStarted("08:45", "08:45")).toBe(true);
    expect(hasStarted("08:45", "13:10")).toBe(true);
  });

  it("compares in the school's timezone (localTime)", () => {
    // 06:50 UTC is 08:50 in Johannesburg.
    const now = new Date("2027-01-18T06:50:00Z");
    expect(localTime("Africa/Johannesburg", now)).toBe("08:50");
    expect(hasStarted("08:45", localTime("Africa/Johannesburg", now))).toBe(true);
    expect(localTime("Africa/Johannesburg", new Date("2027-01-18T22:05:00Z"))).toBe("00:05");
  });
});

describe("right of response", () => {
  const openedAt = new Date("2027-01-18T09:00:00Z");
  const due = responseDueAt(openedAt);

  it(`waits ${RESPONSE_WINDOW_HOURS} hours for the teacher`, () => {
    expect(due.toISOString()).toBe("2027-01-20T09:00:00.000Z");
    expect(
      readyToDecide({ createdAt: openedAt, respondedAt: null }, new Date(due.getTime() - 1)),
    ).toBe(false);
    expect(readyToDecide({ createdAt: openedAt, respondedAt: null }, due)).toBe(true);
  });

  it("is ready as soon as the teacher responds", () => {
    const respondedAt = new Date("2027-01-18T10:00:00Z");
    expect(readyToDecide({ createdAt: openedAt, respondedAt }, respondedAt)).toBe(true);
  });
});

describe("patternFlags", () => {
  const upheld = (teacherMembershipId: string, date: string) =>
    ({ teacherMembershipId, date, status: "upheld" }) as const;

  it(`flags ${PATTERN_RULE.upheld} upheld cases within ${PATTERN_RULE.days} days, most first`, () => {
    const flags = patternFlags(
      [
        upheld("t1", "2027-02-01"),
        upheld("t1", "2027-02-08"),
        upheld("t1", "2027-02-15"),
        upheld("t2", "2027-02-02"),
        upheld("t2", "2027-02-03"),
        upheld("t2", "2027-02-04"),
        upheld("t2", "2027-02-05"),
        upheld("t3", "2027-02-10"),
        upheld("t3", "2027-02-11"),
      ],
      "2027-02-15",
    );
    expect(flags).toEqual([
      { teacherMembershipId: "t2", upheld: 4 },
      { teacherMembershipId: "t1", upheld: 3 },
    ]);
  });

  it("counts only upheld cases inside the window (inclusive)", () => {
    const today = "2027-02-28";
    // 28 days up to and including today start on 1 Feb.
    const cases = [
      upheld("t1", "2027-01-31"),
      upheld("t1", "2027-02-01"),
      upheld("t1", "2027-02-14"),
      { teacherMembershipId: "t1", date: "2027-02-20", status: "dismissed" as const },
      { teacherMembershipId: "t1", date: "2027-02-21", status: "open" as const },
    ];
    expect(patternFlags(cases, today)).toEqual([]);
    expect(patternFlags([...cases, upheld("t1", "2027-02-28")], today)).toEqual([
      { teacherMembershipId: "t1", upheld: 3 },
    ]);
    // Future-dated cases don't count.
    expect(patternFlags([...cases, upheld("t1", "2027-03-01")], today)).toEqual([]);
  });
});
