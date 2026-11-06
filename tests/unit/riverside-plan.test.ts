import { describe, expect, it } from "vitest";

import { addDays, localDate } from "@/lib/dates";
import { RISK_WINDOW_DAYS, riskOf } from "@/server/services/risk";

import {
  LEARNERS,
  RIVERSIDE_ACCOUNTS,
  buildRiversideEarlyWarning,
  nextWeekdays,
} from "../../prisma/riverside";

// Two weeks of run dates, 11:00 in Johannesburg, weekends included.
const runs = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2026, 10, 2 + i, 9)));

describe("Riverside demo plan", () => {
  it("one account per role, on reserved domains; the learner has a username", () => {
    expect(RIVERSIDE_ACCOUNTS.map((a) => a.role).sort()).toEqual([
      "admin",
      "hod",
      "learner",
      "parent",
      "principal",
      "teacher",
    ]);
    for (const a of RIVERSIDE_ACCOUNTS) {
      if (a.role === "learner") expect(a.email.endsWith(".internal")).toBe(true);
      else expect(a.email.endsWith("@riverside.test")).toBe(true);
    }
  });

  it("10A has a red, an amber and green learners, whatever day the seed runs", () => {
    for (const now of runs) {
      const ew = buildRiversideEarlyWarning(now);
      const from = addDays(localDate("Africa/Johannesburg", now), -(RISK_WINDOW_DAYS - 1));
      const level = (i: number) => {
        const n = `RHS-${String(i + 1).padStart(3, "0")}`;
        const marks = ew.attendance.filter((a) => a.admissionNumber === n);
        return riskOf({
          present: marks.filter((m) => m.status === "present").length,
          late: 0,
          absent: marks.filter((m) => m.status === "absent").length,
          missedWork: ew.missedWork.filter((w) => w.admissionNumber === n && w.dueDate >= from)
            .length,
        }).risk;
      };
      LEARNERS.forEach((l, i) => {
        if (l.class === "10A") expect(level(i)).toBe(l.pattern);
      });
    }
  });

  it("meeting slots fall on the next two weekdays", () => {
    expect(nextWeekdays(new Date("2026-11-06T09:00:00Z"))).toEqual(["2026-11-09", "2026-11-10"]);
    expect(nextWeekdays(new Date("2026-11-10T09:00:00Z"))).toEqual(["2026-11-11", "2026-11-12"]);
  });
});
