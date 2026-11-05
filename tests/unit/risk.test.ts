import { describe, expect, it } from "vitest";

import { RISK_RULES, riskOf, riskOrder } from "@/server/services/risk";

const facts = (present: number, absent: number, missedWork = 0, late = 0) => ({
  present,
  late,
  absent,
  missedWork,
});

describe("riskOf: attendance", () => {
  it("90% or better is green; below 90% amber; below 80% red", () => {
    expect(riskOf(facts(9, 1))).toEqual({ risk: "green", reasons: [] });
    expect(riskOf(facts(17, 3))).toEqual({
      risk: "amber",
      reasons: ["Absent 3 of 20 school days (85% attendance)"],
    });
    expect(riskOf(facts(8, 2)).risk).toBe("amber"); // exactly 80%
    expect(riskOf(facts(7, 3))).toEqual({
      risk: "red",
      reasons: ["Absent 3 of 10 school days (70% attendance)"],
    });
  });

  it("late counts as attended", () => {
    expect(riskOf(facts(5, 1, 0, 4)).risk).toBe("green");
  });

  it(`isn't judged on fewer than ${RISK_RULES.minDaysRecorded} recorded days`, () => {
    expect(riskOf(facts(0, 4))).toEqual({ risk: "green", reasons: [] });
    expect(riskOf(facts(0, 5)).risk).toBe("red");
  });
});

describe("riskOf: missed work", () => {
  it("2 or more pieces is amber; 4 or more red", () => {
    expect(riskOf(facts(0, 0, 1)).risk).toBe("green");
    expect(riskOf(facts(0, 0, 2))).toEqual({
      risk: "amber",
      reasons: ["2 pieces of work not handed in"],
    });
    expect(riskOf(facts(0, 0, 4)).risk).toBe("red");
  });
});

describe("riskOf: combined", () => {
  it("the worst indicator wins, and every flagged indicator is a reason", () => {
    const { risk, reasons } = riskOf(facts(17, 3, 4));
    expect(risk).toBe("red");
    expect(reasons).toHaveLength(2);
  });

  it("sorts red first", () => {
    const sorted = (["green", "red", "amber"] as const)
      .slice()
      .sort((a, b) => riskOrder(a) - riskOrder(b));
    expect(sorted).toEqual(["red", "amber", "green"]);
  });
});
