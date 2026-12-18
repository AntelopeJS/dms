import type {
  AgendaDayKey,
  AgendaOccurrence,
  AgendaPlacement,
} from "./agendaModel";
import type { AgendaDropTarget } from "./agendaDragModel";
import {
  addDays,
  MINUTES_PER_DAY,
  MINUTE_MS,
  zonedMinutes,
  zonedDayKey,
  zonedEpoch,
} from "./agendaTime";

/** The options a placement reads. */
export interface AgendaDragConfig {
  timeZone: string;
  hiddenDays: number[];
  snapMinutes: number;
  defaultDurationMinutes: number;
  /** The shortest a resize or a range may make an event. */
  minDurationMinutes: number;
}

/** A move or a resize: the occurrence it changes, and where the pointer went down. */
export interface AgendaOccurrenceDrag {
  kind: "move" | "resizeStart" | "resizeEnd";
  occurrence: AgendaOccurrence;
  origin: AgendaDropTarget | null;
  /** The resource of the column or row the chip was grabbed in. */
  resourceId?: string;
}

/** A range dragged over empty days or times, where a new event goes. */
export interface AgendaCreateDrag {
  kind: "create";
  origin: AgendaDropTarget | null;
}

/** What is being dragged, and where the pointer went down. */
export type AgendaDragSource = AgendaOccurrenceDrag | AgendaCreateDrag;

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

export const timedFrom = (start: number, length: number): AgendaPlacement => ({
  start,
  end: start + length,
  allDay: false,
});

/** The placement an occurrence has now. */
export function occurrencePlacement(
  occurrence: AgendaOccurrence,
): AgendaPlacement {
  return {
    start: occurrence.start,
    end: occurrence.end,
    allDay: occurrence.allDay,
  };
}

/** Both placements put an event at the same place. */
export function samePlacement(a: AgendaPlacement, b: AgendaPlacement): boolean {
  return a.start === b.start && a.end === b.end && a.allDay === b.allDay;
}

export function allDayPlacement(
  first: AgendaDayKey,
  last: AgendaDayKey,
  config: AgendaDragConfig,
): AgendaPlacement {
  const [from, to] = first <= last ? [first, last] : [last, first];
  return {
    start: zonedEpoch(from, 0, config.timeZone),
    end: zonedEpoch(addDays(to, 1), 0, config.timeZone),
    allDay: true,
  };
}

/** The last day a placement covers, inclusive. */
export function lastDayOf(
  placement: AgendaPlacement,
  timeZone: string,
): AgendaDayKey {
  return placement.allDay
    ? addDays(zonedDayKey(placement.end, timeZone), -1)
    : zonedDayKey(placement.end - 1, timeZone);
}
