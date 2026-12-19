import type { CalendarDayKey, CalendarOccurrence } from "./calendarModel";
import { occurrencesByDay } from "./calendarListLayout";
import {
  addDays,
  addMonths,
  dayKeyOf,
  daysInMonth,
  weekdayOf,
} from "./calendarTime";

const MONTHS_PER_YEAR = 12;
/** The cells of every month row: a month shorter than this has blanks at its end. */
export const PLANNER_DAYS = 31;
const SUNDAY = 0;
const SATURDAY = 6;
const DAY_PAD = 2;

/** A day of a month row of the year planner. */
export interface YearPlannerCell {
  key: string;
  /** `null` for a day the month does not have (30 February). */
  day: CalendarDayKey | null;
  dayOfMonth: number;
  weekend: boolean;
  isToday: boolean;
  /** Every occurrence covering the day, the all-day ones first, then by start. */
  occurrences: CalendarOccurrence[];
}

/** A row of the year planner: a month and its {@link PLANNER_DAYS} cells. */
export interface YearPlannerMonth {
  key: string;
  year: number;
  /** 0–11. */
  month: number;
  cells: YearPlannerCell[];
}

/** What the planner of a year is built from. */
export interface YearPlannerInput {
  year: number;
  today: CalendarDayKey;
  occurrences: readonly CalendarOccurrence[];
}

const pad = (value: number) => String(value).padStart(DAY_PAD, "0");

/** The all-day occurrences first, then the earliest start. */
function byAllDayThenStart(
  a: CalendarOccurrence,
  b: CalendarOccurrence,
): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  return a.start - b.start;
}

function plannerCell(
  month: Pick<YearPlannerMonth, "year" | "month" | "key">,
  dayOfMonth: number,
  input: YearPlannerInput,
  covering: ReadonlyMap<CalendarDayKey, CalendarOccurrence[]>,
): YearPlannerCell {
  const key = `${month.key}-${pad(dayOfMonth)}`;
  if (dayOfMonth > daysInMonth(month.year, month.month + 1))
    return {
      key,
      day: null,
      dayOfMonth,
      weekend: false,
      isToday: false,
      occurrences: [],
    };
  const day = dayKeyOf(month.year, month.month + 1, dayOfMonth);
  const weekday = weekdayOf(day);
  return {
    key,
    day,
    dayOfMonth,
    weekend: weekday === SATURDAY || weekday === SUNDAY,
    isToday: day === input.today,
    occurrences: [...(covering.get(day) ?? [])].sort(byAllDayThenStart),
  };
}

/**
 * The year as a planner: twelve months, each with {@link PLANNER_DAYS} cells.
 * A cell holds every occurrence covering its day, so a timed event is never
 * dropped for a day it falls on.
 */
export function buildYearPlanner(input: YearPlannerInput): YearPlannerMonth[] {
  const covering = occurrencesByDay(
    input.occurrences,
    dayKeyOf(input.year, 1, 1),
    dayKeyOf(input.year, MONTHS_PER_YEAR, PLANNER_DAYS),
  );
  return Array.from({ length: MONTHS_PER_YEAR }, (_, month) => {
    const key = `${input.year}-${pad(month + 1)}`;
    const row = { key, year: input.year, month };
    return {
      ...row,
      cells: Array.from({ length: PLANNER_DAYS }, (_cell, index) =>
        plannerCell(row, index + 1, input, covering),
      ),
    };
  });
}

/** A key that moves the focus among the days of the planner. */
export type YearFocusKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

const YEAR_FOCUS_KEYS: ReadonlySet<string> = new Set<YearFocusKey>([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
]);

export const isYearFocusKey = (key: string): key is YearFocusKey =>
  YEAR_FOCUS_KEYS.has(key);

/**
 * The day an arrow key moves the focus to: a day before or after, or the
 * same day of the month before or after (the month's last day when it is
 * shorter). The day itself when the move leaves the year.
 */
export function moveYearFocus(
  day: CalendarDayKey,
  key: YearFocusKey,
  year: number,
): CalendarDayKey {
  const moved = {
    ArrowLeft: () => addDays(day, -1),
    ArrowRight: () => addDays(day, 1),
    ArrowUp: () => addMonths(day, -1),
    ArrowDown: () => addMonths(day, 1),
  }[key]();
  return moved.startsWith(`${year}-`) ? moved : day;
}
