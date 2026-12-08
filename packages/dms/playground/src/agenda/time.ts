import {
  addDays,
  addMinutes as addMinutesIn,
  dayOf as dayOfIn,
  isDayKey,
  minutesOfDay as minutesOfDayIn,
  timeOf as timeOfIn,
  weekdayOf,
  zonedInstant as zonedInstantIn,
} from "@antelopejs/interface-dms/base/full-agenda-time";

export {
  addDays,
  daysBetween,
  isDayKey,
  minutesBetween,
  weekdayOf,
} from "@antelopejs/interface-dms/base/full-agenda-time";

/**
 * The zone the demos' data is written in. The server may run in any zone
 * (UTC in a container), so every wall time is turned into an instant through
 * Intl: a day of 23 or 25 hours (the last Sunday of March and of October)
 * keeps its shifts at the right hour.
 */
export const DEMO_TIME_ZONE = "Europe/Brussels";

const YEAR_LENGTH = 4;
const MONDAY = 1;
const DAYS_PER_WEEK = 7;

/**
 * The zone a stored event names, or the demo zone when it names none or one
 * Intl does not know: a saved change may carry any text there, and the
 * shared helpers refuse an unknown zone.
 */
export function knownZone(timeZone: string | undefined): string {
  if (timeZone === undefined) return DEMO_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return timeZone;
  } catch {
    return DEMO_TIME_ZONE;
  }
}

/**
 * The instant of a wall time ("09:30", "24:00") on a day, in a zone (the
 * demo zone by default).
 */
export function zonedInstant(
  day: string,
  time: string,
  timeZone = DEMO_TIME_ZONE,
): string {
  return zonedInstantIn(day, time, timeZone);
}

/** The day an instant falls on in a zone (the demo zone by default); a day is its own. */
export function dayOf(value: string, timeZone = DEMO_TIME_ZONE): string {
  return dayOfIn(value, timeZone);
}

/** Minutes since midnight of an instant, in a zone (the demo zone by default). */
export function minutesOfDay(value: string, timeZone = DEMO_TIME_ZONE): number {
  return minutesOfDayIn(value, timeZone);
}

/** "HH:MM" of an instant, in a zone (the demo zone by default). */
export function timeOf(value: string, timeZone = DEMO_TIME_ZONE): string {
  return timeOfIn(value, timeZone);
}

/** The instant `minutes` after another one, written in a zone (the demo zone by default). */
export function addMinutes(
  value: string,
  minutes: number,
  timeZone = DEMO_TIME_ZONE,
): string {
  return addMinutesIn(value, minutes, timeZone);
}

function mondayOf(day: string): string {
  const weekday = weekdayOf(day);
  return addDays(day, weekday === 0 ? -(DAYS_PER_WEEK - 1) : MONDAY - weekday);
}

/** Today, in the demo zone. */
export function todayKey(): string {
  return dayOf(new Date().toISOString());
}

/** The calendar year of today, in the demo zone. */
export function currentYear(): number {
  return Number(todayKey().slice(0, YEAR_LENGTH));
}

/** The Monday of the current week: what the demos' dates hang on. */
export function currentWeek(): string {
  return mondayOf(todayKey());
}

/** Both days, inclusive, as an agenda names a range. */
export interface DayRange {
  from: string;
  to: string;
}

/**
 * The first and last day an event covers, in a zone (the demo zone by
 * default): an all-day event's `end` is its last day, a timed event's `end`
 * is exclusive (a shift ending at midnight does not cover the next day).
 */
export function eventDays(
  start: string,
  end: string | null | undefined,
  allDay: boolean | undefined,
  timeZone?: string,
): DayRange {
  if (allDay || isDayKey(start)) return { from: start, to: end ?? start };
  const first = dayOf(start, timeZone);
  if (!end || Date.parse(end) <= Date.parse(start)) {
    return { from: first, to: first };
  }
  return { from: first, to: dayOf(addMinutes(end, -1), timeZone) };
}
