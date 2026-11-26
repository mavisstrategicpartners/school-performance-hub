import { describe, expect, it } from "vitest";

import { formatAuditTime, formatDate, formatInstant, instantDate, isoDate } from "@/lib/dates";

// Timestamps shown in school time (Africa/Johannesburg, UTC+2, no DST). 22:30 UTC is 00:30 SAST
// the next day: the hour where UTC's date is wrong.
const LATE_UTC = new Date("2026-11-25T22:30:00Z");

describe("instants in school time", () => {
  it("an instant's date is the school's, not UTC's", () => {
    expect(isoDate(LATE_UTC)).toBe("2026-11-25"); // the bug: UTC's date
    expect(instantDate(LATE_UTC)).toBe("2026-11-26");
    expect(formatInstant(LATE_UTC)).toBe(formatDate("2026-11-26"));
  });

  it("audit times are stored in UTC and shown in SAST with the label", () => {
    expect(formatAuditTime(new Date("2026-11-26T12:00:00Z"))).toBe("2026-11-26 14:00 SAST");
    expect(formatAuditTime(LATE_UTC)).toBe("2026-11-26 00:30 SAST");
    expect(formatAuditTime(new Date("2026-11-26T12:00:05Z"), { seconds: true })).toBe(
      "2026-11-26 14:00:05 SAST",
    );
  });
});
