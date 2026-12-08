import type { AgendaRecurrence } from "../full-agenda-types";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MS_PER_DAY = 86_400_000;
const HALF_DAY_MS = MS_PER_DAY / 2;
const DAY_KEY_LENGTH = 10;
const DAYS_PER_WEEK = 7;
const MONTHS_PER_YEAR = 12;
const SERIES_WEEK_START = 1;
const MAX_CANDIDATES = 20_000;
const PAD = 2;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

function pad(value: number): string {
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

/** Whether a text is a day of the calendar, `YYYY-MM-DD`. @internal */
export function isCalendarDay(text: string): boolean {
  if (!DAY_PATTERN.test(text)) return false;
  const [year, month, date] = splitDay(text);
  const day = new Date(Date.UTC(year, month - 1, date));
  return day.getUTCMonth() === month - 1 && day.getUTCDate() === date;
}

/**
 * The instant of a wall time (`09:30`) on a day, in a zone. A wall time the
 * clock goes through twice is its earlier instant. A wall time the clock
 * skips takes the offset after the change.
 *
 * @internal
 */
export function zonedInstant(
  day: string,
  time: string,
  timeZone: string,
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

/** Whether a start or an end is a day (`YYYY-MM-DD`), not an instant. @internal */
export function isDayKey(value: string): boolean {
  return value.length === DAY_KEY_LENGTH;
}

/** The day an instant falls on in a zone. A day is its own. @internal */
export function dayOf(value: string, timeZone: string): string {
  if (isDayKey(value)) return value;
  return dayKeyOf(wallTime(Date.parse(value), formatOf(timeZone)));
}

/** `HH:MM` of an instant in a zone. @internal */
export function timeOf(value: string, timeZone: string): string {
  const wall = wallTime(Date.parse(value), formatOf(timeZone));
  return `${pad(wall.hour)}:${pad(wall.minute)}`;
}

/** The instant `minutes` after another one, written in a zone. @internal */
export function addMinutes(
  value: string,
  minutes: number,
  timeZone: string,
): string {
  return isoInstant(Date.parse(value) + minutes * MS_PER_MINUTE, timeZone);
}

/** Minutes from one instant to another. @internal */
export function minutesBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_MINUTE);
}

/** The day `count` days after another one, or before it when `count` is negative. @internal */
export function addDays(day: string, count: number): string {
  const [year, month, date] = splitDay(day);
  return new Date(Date.UTC(year, month - 1, date + count))
    .toISOString()
    .slice(0, DAY_KEY_LENGTH);
}

/** Days from one day to another. @internal */
export function daysBetween(from: string, to: string): number {
  const [fromYear, fromMonth, fromDate] = splitDay(from);
  const [toYear, toMonth, toDate] = splitDay(to);
  return Math.round(
    (Date.UTC(toYear, toMonth - 1, toDate) -
      Date.UTC(fromYear, fromMonth - 1, fromDate)) /
      MS_PER_DAY,
  );
}

function weekdayOf(day: string): number {
  const [year, month, date] = splitDay(day);
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
}

function addMonths(day: string, count: number): string {
  const [year, month] = splitDay(day);
  const first = new Date(Date.UTC(year, month - 1 + count, 1));
  return dayKeyOf({
    year: first.getUTCFullYear(),
    month: first.getUTCMonth() + 1,
    day: 1,
  });
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

type DayWalk = (visit: (day: string) => boolean) => void;

const intervalOf = (rule: AgendaRecurrence) =>
  Math.max(1, Math.floor(rule.interval ?? 1));

function walkDaily(start: string, rule: AgendaRecurrence): DayWalk {
  return (visit) => {
    for (let index = 0; index < MAX_CANDIDATES; index++) {
      if (!visit(addDays(start, index * intervalOf(rule)))) return;
    }
  };
}

function walkWeekly(start: string, rule: AgendaRecurrence): DayWalk {
  const weekdays = rule.weekdays?.length ? rule.weekdays : [weekdayOf(start)];
  const offsets = [...new Set(weekdays)]
    .map(
      (weekday) =>
        (weekday - SERIES_WEEK_START + DAYS_PER_WEEK) % DAYS_PER_WEEK,
    )
    .sort((left, right) => left - right);
  const firstWeek = addDays(
    start,
    -((weekdayOf(start) - SERIES_WEEK_START + DAYS_PER_WEEK) % DAYS_PER_WEEK),
  );
  return (visit) => {
    for (let week = 0; week < MAX_CANDIDATES; week++) {
      const monday = addDays(
        firstWeek,
        week * DAYS_PER_WEEK * intervalOf(rule),
      );
      for (const offset of offsets) {
        const day = addDays(monday, offset);
        if (day >= start && !visit(day)) return;
      }
    }
  };
}

function walkMonths(start: string, step: number): DayWalk {
  const [, , date] = splitDay(start);
  return (visit) => {
    for (let index = 0; index < MAX_CANDIDATES; index++) {
      const [year, month] = splitDay(addMonths(start, index * step));
      if (date > daysInMonth(year, month)) continue;
      if (!visit(dayKeyOf({ year, month, day: date }))) return;
    }
  };
}

const WALKS: Record<
  AgendaRecurrence["frequency"],
  (start: string, rule: AgendaRecurrence) => DayWalk
> = {
  daily: walkDaily,
  weekly: walkWeekly,
  monthly: (start, rule) => walkMonths(start, intervalOf(rule)),
  yearly: (start, rule) =>
    walkMonths(start, intervalOf(rule) * MONTHS_PER_YEAR),
};

/** Where a series stands on a day: how many days it fell on before it, and the first it falls on from it. */
interface SeriesCut {
  /** The days the series fell on before the cut, its `exceptions` counted, as `count` counts them. */
  before: number;
  /** The first day the series falls on from the cut, its `exceptions` counted. Absent when it ended before. */
  first?: string;
}

/**
 * Where a series starting on `start` stands on `day`, walked as the agenda
 * expands it: `count` counts every day from the start, its exceptions
 * included, and `until` is the last day it may fall on.
 *
 * @internal
 */
export function cutSeries(
  start: string,
  rule: AgendaRecurrence,
  day: string,
): SeriesCut {
  const limit =
    rule.count && rule.count > 0 ? Math.floor(rule.count) : Infinity;
  const cut: SeriesCut = { before: 0 };
  WALKS[rule.frequency](
    start,
    rule,
  )((candidate) => {
    if (rule.until && candidate > rule.until) return false;
    if (cut.before >= limit) return false;
    if (candidate >= day) {
      cut.first = candidate;
      return false;
    }
    cut.before += 1;
    return true;
  });
  return cut;
}
