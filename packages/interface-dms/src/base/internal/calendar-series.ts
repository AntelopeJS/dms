import type { CalendarRecurrence } from "../calendar-types";
import { addDays, weekdayOf } from "../calendar-time";

const DAYS_PER_WEEK = 7;
const MONTHS_PER_YEAR = 12;
const SERIES_WEEK_START = 1;
const MAX_CANDIDATES = 20_000;
const DAY_KEY_LENGTH = 10;

type DayWalk = (visit: (day: string) => boolean) => void;

const intervalOf = (rule: CalendarRecurrence) =>
  Math.max(1, Math.floor(rule.interval ?? 1));

function walkDaily(start: string, rule: CalendarRecurrence): DayWalk {
  return (visit) => {
    for (let index = 0; index < MAX_CANDIDATES; index++) {
      if (!visit(addDays(start, index * intervalOf(rule)))) return;
    }
  };
}

function walkWeekly(start: string, rule: CalendarRecurrence): DayWalk {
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
  const [year = 0, month = 1, startDate = 1] = start.split("-").map(Number);
  return (visit) => {
    for (let index = 0; index < MAX_CANDIDATES; index++) {
      const first = new Date(Date.UTC(year, month - 1 + index * step, 1));
      const length = new Date(
        Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
      ).getUTCDate();
      if (startDate > length) continue;
      const day = addDays(
        first.toISOString().slice(0, DAY_KEY_LENGTH),
        startDate - 1,
      );
      if (!visit(day)) return;
    }
  };
}

const WALKS: Record<
  CalendarRecurrence["frequency"],
  (start: string, rule: CalendarRecurrence) => DayWalk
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
 * Where a series starting on `start` stands on `day`, walked as the calendar
 * expands it: `count` counts every day from the start, its exceptions
 * included, and `until` is the last day it may fall on.
 *
 * @internal
 */
export function cutSeries(
  start: string,
  rule: CalendarRecurrence,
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
