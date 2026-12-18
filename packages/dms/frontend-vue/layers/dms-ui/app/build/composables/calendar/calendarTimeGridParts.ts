import type { CalendarResource } from "../../../types/calendar.generated";
import type { CalendarDay, CalendarPlacement } from "./calendarModel";
import type { CalendarPlacedSpan } from "./calendarTimeGridLayout";
import { addDays, zonedDayKey, zonedMinutes } from "./calendarTime";

/** Pixels of the hour gutter. */
export const GRID_GUTTER_WIDTH = 56;
const MINUTES_PER_HOUR = 60;

/** A column of a time grid: a day, and in a `resources` view the resource it is of. */
export interface CalendarGridColumnModel {
  key: string;
  day: CalendarDay;
  resourceId?: string;
}

/**
 * The columns of a time grid: a column per day, or in a `resources` view a
 * run of the days per resource, the resources first.
 */
export function gridColumns(
  days: readonly CalendarDay[],
  resources: readonly CalendarResource[] | null,
): CalendarGridColumnModel[] {
  if (!resources) return days.map((day) => ({ key: day.key, day }));
  return resources.flatMap((resource) =>
    days.map((day) => ({
      key: `${resource.id}|${day.key}`,
      day,
      resourceId: resource.id,
    })),
  );
}

/** The columns under one resource of the header: where its cell starts and how many columns it spans. */
export interface CalendarResourceHeaderCell {
  resource: CalendarResource;
  first: number;
  span: number;
}

/** The resource cells of the header row of a `resources` view, over `daysPerResource` columns each. */
export function resourceHeaderCells(
  resources: readonly CalendarResource[],
  daysPerResource: number,
): CalendarResourceHeaderCell[] {
  return resources.map((resource, index) => ({
    resource,
    first: index * daysPerResource,
    span: daysPerResource,
  }));
}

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
  placement: CalendarPlacement,
  timeZone: string,
): CalendarPlacedSpan {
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
