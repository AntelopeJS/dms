import type { CalendarEvent } from "@antelopejs/interface-dms/base/calendar";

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
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MS_PER_DAY = 86_400_000;
const HALF_DAY_MS = MS_PER_DAY / 2;
const DAY_KEY_LENGTH = 10;
const PAD = 2;

const FORMATS = new Map<string, Intl.DateTimeFormat>();

function formatOf(timeZone: string): Intl.DateTimeFormat {
  const known = FORMATS.get(timeZone);
  if (known) return known;
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  FORMATS.set(timeZone, format);
  return format;
}

interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function wallTime(ms: number, format: Intl.DateTimeFormat): WallTime {
  const parts: Record<string, number> = {};
  for (const part of format.formatToParts(new Date(ms))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 1,
    day: parts.day ?? 1,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
  };
}

export function pad(value: number): string {
  return String(Math.abs(value)).padStart(PAD, "0");
}

function offsetMinutes(ms: number, format: Intl.DateTimeFormat): number {
  const wall = wallTime(ms, format);
  const asUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
  );
  const floored = Math.floor(ms / MS_PER_MINUTE) * MS_PER_MINUTE;
  return Math.round((asUtc - floored) / MS_PER_MINUTE);
}

function dayKeyOf(wall: Pick<WallTime, "year" | "month" | "day">): string {
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
}

function isoInstant(ms: number, timeZone: string): string {
  const format = formatOf(timeZone);
  const offset = offsetMinutes(ms, format);
  const wall = wallTime(ms, format);
  const sign = offset < 0 ? "-" : "+";
  const hours = Math.floor(Math.abs(offset) / MINUTES_PER_HOUR);
  const minutes = Math.abs(offset) % MINUTES_PER_HOUR;
  return `${dayKeyOf(wall)}T${pad(wall.hour)}:${pad(wall.minute)}:00${sign}${pad(hours)}:${pad(minutes)}`;
}

function splitDay(day: string): [number, number, number] {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return [year, month, date];
}

/**
 * The instant of a wall time ("09:30", "24:00") on a day, in a zone (the
 * demo zone by default). A wall time the clock goes through twice is its
 * earlier instant, and one the clock skips takes the offset after the change.
 */
export function zonedInstant(
  day: string,
  time: string,
  timeZone = DEMO_TIME_ZONE,
): string {
  const format = formatOf(timeZone);
  const [year, month, date] = splitDay(day);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const wall = Date.UTC(year, month - 1, date, hour, minute);
  const offsets = [
    ...new Set([
      offsetMinutes(wall - HALF_DAY_MS, format),
      offsetMinutes(wall + HALF_DAY_MS, format),
    ]),
  ].sort((left, right) => right - left);
  for (const offset of offsets) {
    const instant = wall - offset * MS_PER_MINUTE;
    if (offsetMinutes(instant, format) === offset) {
      return isoInstant(instant, timeZone);
    }
  }
  const guess = wall - offsetMinutes(wall, format) * MS_PER_MINUTE;
  return isoInstant(
    wall - offsetMinutes(guess, format) * MS_PER_MINUTE,
    timeZone,
  );
}

/** Whether a start or an end is a day (`YYYY-MM-DD`), not an instant. */
export function isDayKey(value: string): boolean {
  return value.length === DAY_KEY_LENGTH;
}

/** The day an instant falls on in a zone (the demo zone by default); a day is its own. */
export function dayOf(value: string, timeZone = DEMO_TIME_ZONE): string {
  if (isDayKey(value)) return value;
  return dayKeyOf(wallTime(Date.parse(value), formatOf(timeZone)));
}

/** Minutes since midnight of an instant, in a zone (the demo zone by default). */
export function minutesOfDay(value: string, timeZone = DEMO_TIME_ZONE): number {
  const wall = wallTime(Date.parse(value), formatOf(timeZone));
  return wall.hour * MINUTES_PER_HOUR + wall.minute;
}

/** Minutes since midnight of a wall time ("08:00"). */
export function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

/** "HH:MM" of an instant, in a zone (the demo zone by default). */
export function timeOf(value: string, timeZone = DEMO_TIME_ZONE): string {
  const wall = wallTime(Date.parse(value), formatOf(timeZone));
  return `${pad(wall.hour)}:${pad(wall.minute)}`;
}

/** The instant `minutes` after another one, written in a zone (the demo zone by default). */
export function addMinutes(
  value: string,
  minutes: number,
  timeZone = DEMO_TIME_ZONE,
): string {
  return isoInstant(Date.parse(value) + minutes * MS_PER_MINUTE, timeZone);
}

/** The day `count` days after another one, or before it when `count` is negative. */
export function addDays(day: string, count: number): string {
  const [year, month, date] = splitDay(day);
  return new Date(Date.UTC(year, month - 1, date + count))
    .toISOString()
    .slice(0, DAY_KEY_LENGTH);
}

/** Days from one day to another. */
export function daysBetween(from: string, to: string): number {
  const [fromYear, fromMonth, fromDate] = splitDay(from);
  const [toYear, toMonth, toDate] = splitDay(to);
  return Math.round(
    (Date.UTC(toYear, toMonth - 1, toDate) -
      Date.UTC(fromYear, fromMonth - 1, fromDate)) /
      MS_PER_DAY,
  );
}

/** The day of the week of a day: 0 Sunday to 6 Saturday. */
export function weekdayOf(day: string): number {
  const [year, month, date] = splitDay(day);
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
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

/** Both days, inclusive, as a calendar names a range. */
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

/** A start and an end, as ISO instants. */
interface TimeSpan {
  start: string;
  end: string;
}

type EventMoments = Pick<CalendarEvent, "start" | "end" | "allDay">;

/** Whether an event covers whole days: it says so, or its start is a day. */
export function isAllDay({ allDay, start }: EventMoments): boolean {
  return !!allDay || isDayKey(start);
}

/**
 * The instants an event starts and ends at, in the demo zone: an all-day event
 * holds its days from midnight to midnight, and a timed event without an end
 * lasts an hour, as the calendar draws it.
 */
export function eventInstants(event: EventMoments): TimeSpan {
  const { start, end } = event;
  if (!isAllDay(event)) {
    return { start, end: end ?? addMinutes(start, MINUTES_PER_HOUR) };
  }
  return {
    start: zonedInstant(dayOf(start), "00:00"),
    end: zonedInstant(dayOf(end ?? start), "24:00"),
  };
}

/** Whether an event ends at the moment it starts, or before. */
export function endsBeforeStart(event: EventMoments): boolean {
  const { start, end } = eventInstants(event);
  return Date.parse(end) <= Date.parse(start);
}

/** Whether two events hold a same moment. Events that only touch do not. */
export function overlaps(event: EventMoments, other: EventMoments): boolean {
  const span = eventInstants(event);
  const taken = eventInstants(other);
  return (
    Date.parse(span.start) < Date.parse(taken.end) &&
    Date.parse(taken.start) < Date.parse(span.end)
  );
}
