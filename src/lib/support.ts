// Support-mode time rules (G-21). Pure, so they are unit-tested without a database or clock.

export const SUPPORT_DEFAULT_MINUTES = 30;
export const SUPPORT_MAX_MINUTES = 120;
export const SUPPORT_MIN_REASON = 10;

export type SupportWindow = { expiresAt: Date; endedAt: Date | null };

export type SupportState = "active" | "expired" | "ended";

// Ended (by the exit button or by an earlier expiry check) beats everything; otherwise the session
// is active strictly before expiresAt and expired from that instant on.
export function supportState(window: SupportWindow, now: Date): SupportState {
  if (window.endedAt) return "ended";
  return now.getTime() < window.expiresAt.getTime() ? "active" : "expired";
}

export function isSupportActive(window: SupportWindow | null | undefined, now: Date): boolean {
  return !!window && supportState(window, now) === "active";
}

export class SupportDurationError extends Error {}

// When a session that starts at `startedAt` and lasts `minutes` ends. 1–120 whole minutes.
export function supportExpiry(startedAt: Date, minutes: number): Date {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > SUPPORT_MAX_MINUTES) {
    throw new SupportDurationError(
      `Support sessions last 1 to ${SUPPORT_MAX_MINUTES} whole minutes.`,
    );
  }
  return new Date(startedAt.getTime() + minutes * 60_000);
}

// "HH:MM" in the given IANA time zone, for the support banner.
export function clockTime(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(at);
}
