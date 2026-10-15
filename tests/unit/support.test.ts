import { describe, expect, it } from "vitest";

import {
  SUPPORT_MAX_MINUTES,
  SupportDurationError,
  clockTime,
  isSupportActive,
  supportExpiry,
  supportState,
} from "@/lib/support";
import { supportEntryInput } from "@/lib/validation";

const START = new Date("2026-10-15T08:00:00Z");
const at = (min: number) => new Date(START.getTime() + min * 60_000);

describe("support-mode expiry (pure)", () => {
  const window = { expiresAt: at(30), endedAt: null };

  it("is active before expiresAt", () => {
    expect(supportState(window, START)).toBe("active");
    expect(supportState(window, at(29.99))).toBe("active");
    expect(isSupportActive(window, at(10))).toBe(true);
  });

  it("is expired from the expiry instant onward", () => {
    expect(supportState(window, at(30))).toBe("expired");
    expect(supportState(window, at(500))).toBe("expired");
    expect(isSupportActive(window, at(30))).toBe(false);
  });

  it("ended beats active: manual exit revokes access instantly", () => {
    expect(supportState({ expiresAt: at(30), endedAt: at(5) }, at(6))).toBe("ended");
    expect(isSupportActive({ expiresAt: at(30), endedAt: at(5) }, at(6))).toBe(false);
  });

  it("no window means no access", () => {
    expect(isSupportActive(null, START)).toBe(false);
    expect(isSupportActive(undefined, START)).toBe(false);
  });

  it("time-box: default 30, max 120, whole minutes only", () => {
    expect(supportExpiry(START, 30)).toEqual(at(30));
    expect(supportExpiry(START, SUPPORT_MAX_MINUTES)).toEqual(at(120));
    for (const bad of [0, -5, 121, 30.5, Number.NaN])
      expect(() => supportExpiry(START, bad)).toThrow(SupportDurationError);
  });

  it("banner time is HH:MM in the school's timezone", () => {
    expect(clockTime(at(30), "Africa/Johannesburg")).toBe("10:30");
    expect(clockTime(at(30), "UTC")).toBe("08:30");
  });
});

describe("support entry validation", () => {
  const ok = { schoolId: "s1", reason: "Investigating a timetable bug", confirmed: true };

  it("defaults the duration to 30 minutes", () => {
    expect(supportEntryInput.parse(ok).durationMinutes).toBe(30);
  });

  it("requires a school", () => {
    expect(supportEntryInput.safeParse({ ...ok, schoolId: "" }).success).toBe(false);
  });

  it("requires a reason of at least 10 characters", () => {
    expect(supportEntryInput.safeParse({ ...ok, reason: "" }).success).toBe(false);
    expect(supportEntryInput.safeParse({ ...ok, reason: "too short" }).success).toBe(false);
    expect(supportEntryInput.safeParse({ ...ok, reason: "   padded    " }).success).toBe(false);
  });

  it("refuses more than 120 minutes", () => {
    expect(supportEntryInput.safeParse({ ...ok, durationMinutes: 121 }).success).toBe(false);
    expect(supportEntryInput.safeParse({ ...ok, durationMinutes: 120 }).success).toBe(true);
  });

  it("requires the explicit confirmation", () => {
    expect(supportEntryInput.safeParse({ ...ok, confirmed: false }).success).toBe(false);
  });
});
