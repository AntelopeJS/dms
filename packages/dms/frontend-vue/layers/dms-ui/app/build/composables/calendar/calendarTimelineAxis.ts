import type { CalendarTimelineScale } from "../../../types/calendar.generated";
import type { CalendarDay, CalendarDayKey } from "./calendarModel";
import type { ParsedCalendarSlot } from "./calendarSlots";
import { MINUTES_PER_DAY, zonedEpoch } from "./calendarTime";

const MINUTES_PER_HOUR = 60;

/** One column of a timeline: an hour, a slot or a day. */
export interface TimelineColumn {
  index: number;
  day: CalendarDayKey;
  /** Index of its day among the days of the range. */
  dayIndex: number;
  /** Epoch ms. */
  start: number;
  end: number;
  /** Wall-clock minutes of its start in its day, 0 for a day column. */
  minutes: number;
  label: string;
  /** The first column of its day. */
  firstOfDay: boolean;
}

/** How the columns are named. */
export interface TimelineLabels {
  hour: (epoch: number) => string;
  slot: (slot: ParsedCalendarSlot) => string;
  day: (day: CalendarDay) => string;
}

/** What the columns are built from. */
export interface TimelineAxisInput {
  days: readonly CalendarDay[];
  scale: CalendarTimelineScale;
  slots: readonly ParsedCalendarSlot[];
  dayStartMinutes: number;
  dayEndMinutes: number;
  timeZone: string;
  labels: TimelineLabels;
}

type ColumnDraft = Omit<TimelineColumn, "index" | "firstOfDay">;

function dayColumns(
  day: CalendarDay,
  dayIndex: number,
  input: TimelineAxisInput,
): ColumnDraft[] {
  const base = { day: day.key, dayIndex };
  const { timeZone, labels } = input;
  if (input.scale === "day")
    return [
      {
        ...base,
        start: day.start,
        end: day.end,
        minutes: 0,
        label: labels.day(day),
      },
    ];
  if (input.scale === "slot")
    return input.slots.map((slot) => ({
      ...base,
      start: zonedEpoch(day.key, slot.startMinutes, timeZone),
      end: zonedEpoch(day.key, slot.endMinutes, timeZone),
      minutes: slot.startMinutes,
      label: labels.slot(slot),
    }));
  const first = Math.max(0, input.dayStartMinutes);
  const last = Math.min(MINUTES_PER_DAY, input.dayEndMinutes);
  const hours: ColumnDraft[] = [];
  for (let minutes = first; minutes < last; minutes += MINUTES_PER_HOUR) {
    const start = zonedEpoch(day.key, minutes, timeZone);
    hours.push({
      ...base,
      start,
      end: zonedEpoch(
        day.key,
        Math.min(last, minutes + MINUTES_PER_HOUR),
        timeZone,
      ),
      minutes,
      label: labels.hour(start),
    });
  }
  return hours;
}

/**
 * The columns of a timeline over the days shown. A column a clock change
 * skips (02:00 on a spring-forward day) is left out; the hour a fall-back day
 * repeats stays in its column, which lasts two hours.
 */
export function buildTimelineAxis(input: TimelineAxisInput): TimelineColumn[] {
  const columns: TimelineColumn[] = [];
  input.days.forEach((day, dayIndex) => {
    dayColumns(day, dayIndex, input)
      .filter((column) => column.end > column.start)
      .forEach((column, position) => {
        columns.push({
          ...column,
          index: columns.length,
          firstOfDay: position === 0,
        });
      });
  });
  return columns;
}

/**
 * Where an instant falls along the columns, as a fractional column index:
 * inside a column in proportion to the time elapsed in it, between two
 * columns (a break between slots, the night) at the edge of the next one.
 */
export function positionOf(
  columns: readonly TimelineColumn[],
  epoch: number,
): number {
  let low = 0;
  let high = columns.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if ((columns[middle]?.start ?? Infinity) <= epoch) {
      found = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  const column = columns[found];
  if (!column) return 0;
  if (epoch >= column.end) return found + 1;
  return found + (epoch - column.start) / (column.end - column.start);
}

/** The instant at a fractional column index: the inverse of {@link positionOf} inside a column. */
export function instantAt(
  columns: readonly TimelineColumn[],
  position: number,
): number | null {
  if (!columns.length) return null;
  const index = Math.min(Math.max(Math.floor(position), 0), columns.length - 1);
  const column = columns[index];
  if (!column) return null;
  const share = Math.min(Math.max(position - index, 0), 1);
  return column.start + share * (column.end - column.start);
}

/** Where an instant falls when a column shows it, else `null`: the now line is not drawn in a break. */
export function shownPositionOf(
  columns: readonly TimelineColumn[],
  epoch: number,
): number | null {
  const position = positionOf(columns, epoch);
  const column = columns[Math.floor(position)];
  if (!column || epoch < column.start || epoch >= column.end) return null;
  return position;
}

/** The indices of the columns where a new day starts, the first column left out. */
export function dayBreaks(columns: readonly TimelineColumn[]): number[] {
  return columns
    .filter((column) => column.firstOfDay && column.index > 0)
    .map((column) => column.index);
}

/** A run of columns under one cell of the header's day level. */
export interface TimelineDayCell {
  day: CalendarDayKey;
  dayIndex: number;
  first: number;
  count: number;
}

/** The day cells of the header: a cell per day over its columns. */
export function dayCells(
  columns: readonly TimelineColumn[],
): TimelineDayCell[] {
  const cells: TimelineDayCell[] = [];
  for (const column of columns) {
    const last = cells.at(-1);
    if (last && last.day === column.day) last.count += 1;
    else
      cells.push({
        day: column.day,
        dayIndex: column.dayIndex,
        first: column.index,
        count: 1,
      });
  }
  return cells;
}
