import { describe, expect, it } from "vitest";

import {
  DEFAULT_OFFICE_HOURS as HOURS,
  deliverAt,
  isOpen,
  nextOpening,
  zonedInstant,
} from "@/server/services/officeHours";

const SA = "Africa/Johannesburg"; // UTC+2, no daylight saving
// Johannesburg wall-clock time → the instant.
const at = (date: string, time: string) => zonedInstant(date, time, SA);

describe("isOpen", () => {
  it("weekdays from 08:00 up to (not including) 16:00, school time", () => {
    expect(isOpen(at("2026-11-09", "07:59"), SA, HOURS)).toBe(false); // Monday
    expect(isOpen(at("2026-11-09", "08:00"), SA, HOURS)).toBe(true);
    expect(isOpen(at("2026-11-09", "15:59"), SA, HOURS)).toBe(true);
    expect(isOpen(at("2026-11-09", "16:00"), SA, HOURS)).toBe(false);
  });

  it("never on a weekend; holidays are ordinary weekdays (not tied to terms)", () => {
    expect(isOpen(at("2026-11-14", "10:00"), SA, HOURS)).toBe(false); // Saturday
    expect(isOpen(at("2026-11-15", "10:00"), SA, HOURS)).toBe(false); // Sunday
    expect(isOpen(at("2026-12-22", "10:00"), SA, HOURS)).toBe(true); // Tuesday, school holidays
  });

  it("uses the school's clock, not UTC", () => {
    // 06:30 UTC is 08:30 in Johannesburg.
    expect(isOpen(new Date("2026-11-09T06:30:00Z"), SA, HOURS)).toBe(true);
    // 14:30 UTC is 16:30 in Johannesburg.
    expect(isOpen(new Date("2026-11-09T14:30:00Z"), SA, HOURS)).toBe(false);
  });

  it("follows the school's own hours", () => {
    const short = { start: "07:30", end: "14:00" };
    expect(isOpen(at("2026-11-09", "07:45"), SA, short)).toBe(true);
    expect(isOpen(at("2026-11-09", "14:30"), SA, short)).toBe(false);
  });
});

describe("zonedInstant", () => {
  it("turns school-local wall time into the right instant", () => {
    expect(at("2026-11-09", "08:00").toISOString()).toBe("2026-11-09T06:00:00.000Z");
  });

  it("handles a timezone with daylight saving", () => {
    // London: GMT in January, BST (UTC+1) in July.
    expect(zonedInstant("2027-01-11", "08:00", "Europe/London").toISOString()).toBe(
      "2027-01-11T08:00:00.000Z",
    );
    expect(zonedInstant("2027-07-12", "08:00", "Europe/London").toISOString()).toBe(
      "2027-07-12T07:00:00.000Z",
    );
  });
});

describe("nextOpening and deliverAt", () => {
  it("in office hours a message is delivered straight away", () => {
    const now = at("2026-11-10", "11:15");
    expect(deliverAt(now, SA, HOURS)).toEqual(now);
  });

  it("early morning: delivered at 08:00 the same day", () => {
    expect(deliverAt(at("2026-11-10", "06:40"), SA, HOURS)).toEqual(at("2026-11-10", "08:00"));
  });

  it("evening: delivered at 08:00 the next weekday", () => {
    expect(deliverAt(at("2026-11-10", "21:05"), SA, HOURS)).toEqual(at("2026-11-11", "08:00"));
    // Friday evening → Monday.
    expect(deliverAt(at("2026-11-13", "16:00"), SA, HOURS)).toEqual(at("2026-11-16", "08:00"));
  });

  it("weekend: delivered at 08:00 on Monday", () => {
    expect(deliverAt(at("2026-11-14", "09:00"), SA, HOURS)).toEqual(at("2026-11-16", "08:00"));
    expect(deliverAt(at("2026-11-15", "23:59"), SA, HOURS)).toEqual(at("2026-11-16", "08:00"));
  });

  it("just after midnight UTC on a Sunday is still the weekend in Johannesburg", () => {
    // 22:30 UTC Sunday 15 Nov = 00:30 Monday 16 Nov in Johannesburg → 08:00 that Monday.
    expect(nextOpening(new Date("2026-11-15T22:30:00Z"), SA, HOURS)).toEqual(
      at("2026-11-16", "08:00"),
    );
  });

  it("never delivers before it was sent", () => {
    for (let h = 0; h < 24 * 7; h += 1) {
      const now = new Date(at("2026-11-09", "00:00").getTime() + h * 3_600_000);
      const due = deliverAt(now, SA, HOURS);
      expect(due.getTime()).toBeGreaterThanOrEqual(now.getTime());
      expect(isOpen(due, SA, HOURS)).toBe(true);
    }
  });
});
