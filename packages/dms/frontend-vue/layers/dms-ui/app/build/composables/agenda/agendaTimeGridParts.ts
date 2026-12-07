import type { AgendaPlacement } from "./agendaModel";
import type { AgendaPlacedSpan } from "./agendaTimeGridLayout";
import { addDays, zonedDayKey, zonedMinutes } from "./agendaTime";

/** Pixels of the hour gutter. */
export const GRID_GUTTER_WIDTH = 56;
const MINUTES_PER_HOUR = 60;

/** `grid-template-columns` of the grid: the gutter, then a column per day. */
export function gridTemplate(count: number, columnMinWidth: number): string {
  return [
    `${GRID_GUTTER_WIDTH}px`,
    ...Array.from({ length: count }, () => `minmax(${columnMinWidth}px, 1fr)`),
  ].join(" ");
}

/** The width under which the grid scrolls sideways. */
export function gridMinWidth(count: number, columnMinWidth: number): number {
  return GRID_GUTTER_WIDTH + count * columnMinWidth;
}

/**
 * The column under a point `offsetX` pixels from the grid's left edge (the
 * gutter included) of a grid `width` wide, of `count` equal columns; -1 over
 * the gutter.
 */
export function gridColumnAt(
  count: number,
  offsetX: number,
  width: number,
): number {
  if (offsetX < GRID_GUTTER_WIDTH || count === 0) return -1;
  const each = (width - GRID_GUTTER_WIDTH) / count;
  return Math.min(Math.floor((offsetX - GRID_GUTTER_WIDTH) / each), count - 1);
}

/** A placement as the span the grid draws (a drag preview). */
export function placementSpan(
  placement: AgendaPlacement,
  timeZone: string,
): AgendaPlacedSpan {
  const startDay = zonedDayKey(placement.start, timeZone);
  if (placement.allDay) {
    return {
      ...placement,
      startDay,
      endDay: addDays(zonedDayKey(placement.end, timeZone), -1),
      startMinutes: 0,
      endMinutes: 0,
    };
  }
  return {
    ...placement,
    startDay,
    endDay:
      placement.end > placement.start
        ? zonedDayKey(placement.end - 1, timeZone)
        : startDay,
    startMinutes: zonedMinutes(placement.start, timeZone),
    endMinutes: zonedMinutes(placement.end, timeZone),
  };
}

/** The hours labelled in the gutter (minutes from midnight). */
export function hourMarks(dayStart: number, dayEnd: number): number[] {
  const marks: number[] = [];
  for (
    let minutes = Math.ceil(dayStart / MINUTES_PER_HOUR) * MINUTES_PER_HOUR;
    minutes < dayEnd;
    minutes += MINUTES_PER_HOUR
  ) {
    marks.push(minutes);
  }
  return marks;
}
