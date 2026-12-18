import type { CalendarEvent } from "../../../types/calendar.generated";
import type { BlockSaveLine, SaveEdit } from "../block-save/saveTypes";
import { describeWhen, type CalendarDescribeTools } from "./calendarDescribe";
import type { CalendarEdit } from "./calendarModel";
import { eventBounds } from "./calendarOccurrences";
import { CALENDAR_DEFAULT_DURATION_MINUTES } from "./calendarOptions";
import { patchEvent } from "./calendarPatch";

/** What the line of an edit is written with: the calendar's words and zone. */
export interface CalendarSaveLineTools extends Pick<
  CalendarDescribeTools,
  "format" | "t"
> {
  timeZone: string;
}

const EMPTY_EVENT: CalendarEvent = { id: "", title: "", start: "" };

/** The event as it stood before a change, with the fields the change records over its base. */
function eventBefore(change: CalendarEdit): CalendarEvent | undefined {
  return change.base && patchEvent(change.base, change.previous);
}

/** The event as a change leaves it; `undefined` for a delete. */
function eventAfter(
  change: CalendarEdit,
  before: CalendarEvent | undefined,
): CalendarEvent | undefined {
  if (change.kind === "delete") return undefined;
  return patchEvent(before ?? EMPTY_EVENT, change.patch);
}

function whenOf(
  event: CalendarEvent | undefined,
  tools: CalendarSaveLineTools,
): string | undefined {
  const bounds =
    event &&
    eventBounds(event, tools.timeZone, CALENDAR_DEFAULT_DURATION_MINUTES);
  return bounds ? describeWhen(bounds, tools) : undefined;
}

/**
 * How the toasts and the review name an edit of a calendar: the event's title
 * (the new one when the change renames it), and when it was and when it is
 * after the change. A change that leaves the time alone gives the time once,
 * as the detail. A new event has no "before", a deleted one no "after".
 */
export function calendarSaveLine(
  edit: SaveEdit<CalendarEdit, CalendarEvent>,
  tools: CalendarSaveLineTools,
): BlockSaveLine {
  const before = eventBefore(edit.change);
  const after = eventAfter(edit.change, before);
  const was = whenOf(before, tools);
  const now = whenOf(after, tools);
  const title = after?.title ?? before?.title ?? "";
  if (was !== undefined && was === now) return { title, detail: now };
  return {
    title,
    ...(was !== undefined && { before: was }),
    ...(now !== undefined && { after: now }),
  };
}
