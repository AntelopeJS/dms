import type { CalendarRecurrence } from "../../../types/calendar.generated";
import type { CalendarDayKey } from "./calendarModel";
import {
  addDays,
  addMonths,
  DAYS_PER_WEEK,
  daysInMonth,
  dayKeyOf,
  parseDayKey,
  startOfWeek,
  weekdayOf,
} from "./calendarTime";

const SERIES_WEEK_START = 1;
const MONTHS_PER_YEAR = 12;
const MAX_CANDIDATES = 20_000;
const MAX_SHOWN = 400;

/** The days a series falls on within a window, and the day it ends. */
export interface RecurrenceWindow {
  /** First day shown: an occurrence starting earlier and still running is kept. */
  from: CalendarDayKey;
  /** Last day shown, inclusive. */
  to: CalendarDayKey;
  /** Days an occurrence covers past its first (0 for a one-day event). */
  spanDays: number;
}

type DayWalk = (visit: (day: CalendarDayKey) => boolean) => void;

const interval = (rule: CalendarRecurrence) => {
  const step = Math.floor(rule.interval ?? 1);
  return step >= 1 && Number.isFinite(step) ? step : 1;
};

function walkDaily(start: CalendarDayKey, rule: CalendarRecurrence): DayWalk {
  return (visit) => {
    for (let index = 0; index < MAX_CANDIDATES; index++) {
      if (!visit(addDays(start, index * interval(rule)))) return;
    }
  };
}

function walkWeekly(start: CalendarDayKey, rule: CalendarRecurrence): DayWalk {
  const weekdays = rule.weekdays?.length ? rule.weekdays : [weekdayOf(start)];
  const offsets = [...new Set(weekdays)]
    .map(
      (weekday) =>
        (weekday - SERIES_WEEK_START + DAYS_PER_WEEK) % DAYS_PER_WEEK,
    )
    .sort((a, b) => a - b);
  const firstWeek = startOfWeek(start, SERIES_WEEK_START);
  return (visit) => {
    for (let week = 0; week < MAX_CANDIDATES; week++) {
      const monday = addDays(firstWeek, week * DAYS_PER_WEEK * interval(rule));
      for (const offset of offsets) {
        const day = addDays(monday, offset);
        if (day >= start && !visit(day)) return;
      }
    }
  };
}

function walkMonths(start: CalendarDayKey, step: number): DayWalk {
  const { year, month: startMonth, day } = parseDayKey(start);
  const first = dayKeyOf(year, startMonth, 1);
  return (visit) => {
    for (let index = 0; index < MAX_CANDIDATES; index++) {
      const month = parseDayKey(addMonths(first, index * step));
      if (day > daysInMonth(month.year, month.month)) continue;
      if (!visit(dayKeyOf(month.year, month.month, day))) return;
    }
  };
}

const WALKS: Record<
  CalendarRecurrence["frequency"],
  (start: CalendarDayKey, rule: CalendarRecurrence) => DayWalk
> = {
  daily: walkDaily,
  weekly: walkWeekly,
  monthly: (start, rule) => walkMonths(start, interval(rule)),
  yearly: (start, rule) => walkMonths(start, interval(rule) * MONTHS_PER_YEAR),
};

/**
 * The days a series starting on `start` falls on within the window: an
 * occurrence counts while it covers a day of it. `count` counts every
 * occurrence from the start, excluded ones included; `until` is the last day
 * an occurrence may start on. The last {@link MAX_SHOWN} are kept, more than a
 * year of days: a series whose occurrences last for years covers a day by
 * thousands of them.
 */
export function expandRecurrence(
  start: CalendarDayKey,
  rule: CalendarRecurrence,
  window: RecurrenceWindow,
): CalendarDayKey[] {
  const walk = WALKS[rule.frequency]?.(start, rule);
  if (!walk) return [start];
  const exceptions = new Set(rule.exceptions ?? []);
  const limit =
    rule.count && rule.count > 0 ? Math.floor(rule.count) : Infinity;
  const days: CalendarDayKey[] = [];
  let seen = 0;
  walk((day) => {
    if (rule.until && day > rule.until) return false;
    if (day > window.to) return false;
    if (seen >= limit) return false;
    seen += 1;
    const lastDay = addDays(day, window.spanDays);
    if (lastDay >= window.from && !exceptions.has(day)) days.push(day);
    return seen < limit;
  });
  return days.slice(-MAX_SHOWN);
}

/** The key of an occurrence of a series: `<event id>@<day of its start>`. */
export function occurrenceKey(seriesId: string, day: CalendarDayKey): string {
  return `${seriesId}@${day}`;
}
