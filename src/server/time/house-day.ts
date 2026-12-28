import { DateTime } from "luxon";

/** A house day as YYYY-MM-DD. It runs from 04:00 to 04:00 local time. */
export type Day = string;

export interface HouseClock {
  timezone: string;
  dayStartHour: number;
}

export const UNDO_MINUTES = 10;
export const PRICE_FALLBACK_HOURS = 24;

export function houseDay(now: Date, clock: HouseClock): Day {
  const local = DateTime.fromJSDate(now, { zone: clock.timezone });
  const day = local.hour < clock.dayStartHour ? local.minus({ days: 1 }) : local;
  return day.toISODate()!;
}

export function addDays(day: Day, days: number): Day {
  return DateTime.fromISO(day, { zone: "utc" }).plus({ days }).toISODate()!;
}

/** ISO weekday, 1 = Monday. */
export function weekday(day: Day): number {
  return DateTime.fromISO(day, { zone: "utc" }).weekday;
}

/** Prisma reads and writes DATE columns as midnight UTC. */
export function toDbDate(day: Day): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function fromDbDate(date: Date): Day {
  return date.toISOString().slice(0, 10);
}

export function undoDeadline(from: Date): Date {
  return new Date(from.getTime() + UNDO_MINUTES * 60_000);
}

/** Elapsed time, so it is 24 real hours on the days the clocks change too. */
export function fallbackCutoff(now: Date): Date {
  return new Date(now.getTime() - PRICE_FALLBACK_HOURS * 3_600_000);
}
