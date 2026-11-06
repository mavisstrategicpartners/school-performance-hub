// Parent messaging office hours (mvp-plan week 9, "bounded messaging"). Pure, so it can be
// unit-tested with any `now`. The data layer (src/server/db/message.ts) asks deliverAt() for every
// message, on the server; the client's clock is never used.
//
// Office hours are Monday to Friday, School.officeHoursStart to officeHoursEnd (default 08:00 to
// 16:00), in the school's timezone. Not tied to terms: a weekday in the holidays counts (MVP
// decision). Messages written outside office hours are held, not refused: they are delivered at the
// next opening, and nobody sees them or is emailed before then.

import { addDays, localDate, localTime, weekdayOf } from "@/lib/dates";

export type OfficeHours = { start: string; end: string }; // "HH:MM", school time

export const DEFAULT_OFFICE_HOURS: OfficeHours = { start: "08:00", end: "16:00" };

/** Whether `now` falls in office hours: a weekday, from `start` up to (not including) `end`. */
export function isOpen(now: Date, timeZone: string, hours: OfficeHours): boolean {
  if (weekdayOf(localDate(timeZone, now)) === null) return false;
  const time = localTime(timeZone, now);
  return time >= hours.start && time < hours.end;
}

// The UTC offset of `timeZone` at `instant`, in milliseconds (positive east of UTC).
function offsetAt(timeZone: string, instant: Date): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant a school-local date and time ("YYYY-MM-DD", "HH:MM") happens. */
export function zonedInstant(date: string, time: string, timeZone: string): Date {
  const naive = new Date(`${date}T${time}:00.000Z`);
  // Twice, so a time just after a daylight-saving change still lands right.
  const first = new Date(naive.getTime() - offsetAt(timeZone, naive));
  return new Date(naive.getTime() - offsetAt(timeZone, first));
}

/** The next time office hours open, strictly after `now` unless it is the opening minute itself. */
export function nextOpening(now: Date, timeZone: string, hours: OfficeHours): Date {
  let date = localDate(timeZone, now);
  if (localTime(timeZone, now) >= hours.start) date = addDays(date, 1);
  while (weekdayOf(date) === null) date = addDays(date, 1);
  return zonedInstant(date, hours.start, timeZone);
}

/** When a message written at `now` is delivered: straight away in office hours, else the next opening. */
export function deliverAt(now: Date, timeZone: string, hours: OfficeHours): Date {
  return isOpen(now, timeZone, hours) ? now : nextOpening(now, timeZone, hours);
}
