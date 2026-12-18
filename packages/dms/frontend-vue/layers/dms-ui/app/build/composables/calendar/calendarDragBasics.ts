import type {
  CalendarDayKey,
  CalendarOccurrence,
  CalendarPlacement,
} from "./calendarModel";
import type { CalendarDropTarget } from "./calendarDragModel";
import {
  addDays,
  MINUTES_PER_DAY,
  MINUTE_MS,
  zonedMinutes,
  zonedDayKey,
  zonedEpoch,
} from "./calendarTime";

/** The options a placement reads. */
export interface CalendarDragConfig {
  timeZone: string;
  hiddenDays: number[];
  snapMinutes: number;
  defaultDurationMinutes: number;
  /** The shortest a resize or a range may make an event. */
  minDurationMinutes: number;
}

/** A move or a resize: the occurrence it changes, and where the pointer went down. */
export interface CalendarOccurrenceDrag {
  kind: "move" | "resizeStart" | "resizeEnd";
  occurrence: CalendarOccurrence;
  origin: CalendarDropTarget | null;
  /** The resource of the column or row the chip was grabbed in. */
  resourceId?: string;
}

/** A range dragged over empty days or times, where a new event goes. */
export interface CalendarCreateDrag {
  kind: "create";
  origin: CalendarDropTarget | null;
}

/** What is being dragged, and where the pointer went down. */
export type CalendarDragSource = CalendarOccurrenceDrag | CalendarCreateDrag;

/** Rounds `minutes` to the nearest multiple of `step`. */
export function snapTo(minutes: number, step: number): number {
  return step > 0 ? Math.round(minutes / step) * step : minutes;
}

/**
 * An instant snapped to `step` minutes of its zone's wall clock, moved by
 * the snap's difference: the second 02:30 of a fall-back day snaps to the
 * second 02:30, which a wall time read back would turn into the first.
 */
export function snapInstant(
  epoch: number,
  step: number,
  timeZone: string,
  mode: "round" | "floor" = "round",
): number {
  if (step <= 0) return epoch;
  const seconds = (((epoch % MINUTE_MS) + MINUTE_MS) % MINUTE_MS) / MINUTE_MS;
  const exact = zonedMinutes(epoch, timeZone) + seconds;
  const snapped = Math[mode](exact / step) * step;
  const moved = epoch + (snapped - exact) * MINUTE_MS;
  const wall =
    ((snapped % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  if (zonedMinutes(moved, timeZone) === wall) return moved;
  return zonedEpoch(zonedDayKey(epoch, timeZone), snapped, timeZone);
}

export const timedFrom = (
  start: number,
  length: number,
): CalendarPlacement => ({
  start,
  end: start + length,
  allDay: false,
});

/** The placement an occurrence has now. */
export function occurrencePlacement(
  occurrence: CalendarOccurrence,
): CalendarPlacement {
  return {
    start: occurrence.start,
    end: occurrence.end,
    allDay: occurrence.allDay,
  };
}

/** Both placements put an event at the same place. */
export function samePlacement(
  a: CalendarPlacement,
  b: CalendarPlacement,
): boolean {
  return a.start === b.start && a.end === b.end && a.allDay === b.allDay;
}

export function allDayPlacement(
  first: CalendarDayKey,
  last: CalendarDayKey,
  config: CalendarDragConfig,
): CalendarPlacement {
  const [from, to] = first <= last ? [first, last] : [last, first];
  return {
    start: zonedEpoch(from, 0, config.timeZone),
    end: zonedEpoch(addDays(to, 1), 0, config.timeZone),
    allDay: true,
  };
}

/** The last day a placement covers, inclusive. */
export function lastDayOf(
  placement: CalendarPlacement,
  timeZone: string,
): CalendarDayKey {
  return placement.allDay
    ? addDays(zonedDayKey(placement.end, timeZone), -1)
    : zonedDayKey(placement.end - 1, timeZone);
}
