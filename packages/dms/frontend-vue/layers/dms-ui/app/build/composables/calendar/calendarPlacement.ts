import type {
  CalendarDayKey,
  CalendarPlacement,
  CalendarViewRange,
  ResolvedCalendarOptions,
} from "./calendarModel";
import type { CalendarDropTarget } from "./calendarDragModel";
import { CALENDAR_DEFAULT_DURATION_MINUTES } from "./calendarOptions";
import {
  addDays,
  dayStartEpoch,
  MINUTE_MS,
  zonedEpoch,
  zonedMinutes,
} from "./calendarTime";

const MINUTES_PER_HOUR = 60;
const DEFAULT_NEW_MINUTES = 9 * MINUTES_PER_HOUR;
const LATEST_NEW_MINUTES = 23 * MINUTES_PER_HOUR;

/**
 * Where a click on an empty spot creates: a day, or a time with the default
 * length, at the instant under the pointer when the view knows it (the
 * second 02:30 of a fall-back day), or the whole unit under it (a slot of a
 * timeline).
 */
export function placementOfTarget(
  target: CalendarDropTarget,
  options: ResolvedCalendarOptions,
): CalendarPlacement {
  const { timeZone } = options;
  if (target.allDay || target.minutes === undefined) {
    return {
      start: dayStartEpoch(target.day, timeZone),
      end: dayStartEpoch(addDays(target.day, 1), timeZone),
      allDay: true,
    };
  }
  const start =
    target.instant ?? zonedEpoch(target.day, target.minutes, timeZone);
  return {
    start,
    end:
      target.unitEnd ?? start + CALENDAR_DEFAULT_DURATION_MINUTES * MINUTE_MS,
    allDay: false,
  };
}

/**
 * The toolbar's "+ New": the next whole hour of today when the range shows
 * today, else 09:00 on the next day it shows (today is a hidden day) or on its
 * first day, never before `dayStart`. A view that draws whole days
 * (`wholeDay`, the year) gives that day, all day.
 */
export function newEventPlacement(
  range: Pick<CalendarViewRange, "from" | "days">,
  today: CalendarDayKey,
  now: number,
  options: ResolvedCalendarOptions,
  wholeDay = false,
): CalendarPlacement {
  const day = range.days.find(({ key }) => key >= today)?.key ?? range.from;
  const isTodayShown = day === today;
  if (wholeDay) return placementOfTarget({ day, allDay: true }, options);
  const nextHour =
    (Math.floor(zonedMinutes(now, options.timeZone) / MINUTES_PER_HOUR) + 1) *
    MINUTES_PER_HOUR;
  const minutes = Math.min(
    Math.max(
      isTodayShown ? nextHour : DEFAULT_NEW_MINUTES,
      options.dayStartMinutes,
    ),
    LATEST_NEW_MINUTES,
  );
  return placementOfTarget({ day, minutes }, options);
}
