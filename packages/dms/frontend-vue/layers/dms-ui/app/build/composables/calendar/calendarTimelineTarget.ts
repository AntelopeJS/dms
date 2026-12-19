import type { CalendarTimelineScale } from "../../../types/calendar.generated";
import type { CalendarDropTarget } from "./calendarDragModel";
import { instantAt, type TimelineColumn } from "./calendarTimelineAxis";
import { zonedMinutes } from "./calendarTime";

/** What a point of a timeline row is over. */
export interface TimelineTargetInput {
  columns: readonly TimelineColumn[];
  /** The point as a fractional column index. */
  position: number;
  scale: CalendarTimelineScale;
  resourceId: string;
  timeZone: string;
}

/**
 * What a point of a resource's row is over: by hour, the raw instant under
 * it (the drag engine snaps it); by slot, the slot's start and end (a drop
 * snaps to a slot start); by day, the day cell.
 */
export function timelineTargetAt(
  input: TimelineTargetInput,
): CalendarDropTarget | null {
  const { columns, resourceId } = input;
  const column =
    columns[
      Math.min(Math.max(Math.floor(input.position), 0), columns.length - 1)
    ];
  if (!column) return null;
  if (input.scale === "day")
    return { day: column.day, allDay: true, resourceId };
  if (input.scale === "slot")
    return {
      day: column.day,
      minutes: column.minutes,
      instant: column.start,
      unitEnd: column.end,
      resourceId,
    };
  const instant = Math.min(
    instantAt(columns, input.position) ?? column.start,
    column.end - 1,
  );
  return {
    day: column.day,
    minutes: zonedMinutes(instant, input.timeZone),
    instant,
    resourceId,
  };
}
