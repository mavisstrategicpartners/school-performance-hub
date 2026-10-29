import { WEEKDAYS, type Weekday } from "./validation";

// School days are calendar dates in the school's own timezone (School.timezone), stored as
// Postgres DATE. In JS a date is a "YYYY-MM-DD" string, or a Date at UTC midnight for Prisma.

/** Today's date ("YYYY-MM-DD") in `timeZone`. */
export function localDate(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** The time now ("HH:MM", 24-hour) in `timeZone`, to compare with TimetablePeriod times. */
export function localTime(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
}

/** "YYYY-MM-DD" → Date at UTC midnight, the form Prisma reads and writes for @db.Date. */
export const dbDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Date at UTC midnight (from a @db.Date column) → "YYYY-MM-DD". */
export const isoDate = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const d = dbDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

/** The timetable weekday for a date, or null on a weekend. */
export function weekdayOf(iso: string): Weekday | null {
  const day = dbDate(iso).getUTCDay(); // 0 Sunday … 6 Saturday
  return day >= 1 && day <= 5 ? WEEKDAYS[day - 1] : null;
}

/** Monday of the week `iso` falls in. */
export function mondayOf(iso: string): string {
  const day = dbDate(iso).getUTCDay(); // 0 Sunday … 6 Saturday
  return addDays(iso, day === 0 ? -6 : 1 - day);
}

/**
 * 1-based school week of the term that `iso` falls in. Weeks run Monday to Sunday; week 1 is the
 * week the term starts in, even when the term starts mid-week.
 */
export function termWeek(termStart: Date, iso: string): number {
  const days =
    (dbDate(mondayOf(iso)).getTime() - dbDate(mondayOf(isoDate(termStart))).getTime()) / 86_400_000;
  return Math.round(days / 7) + 1;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-ZA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(dbDate(iso));
}
