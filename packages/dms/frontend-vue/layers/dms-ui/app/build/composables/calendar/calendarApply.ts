import type { CalendarEvent } from "../../../types/calendar.generated";
import type {
  CalendarChange,
  CalendarEventPatch,
  CalendarRecurringScope,
} from "../../../types/calendar-save.generated";
import type { CalendarOccurrence } from "./calendarModel";
import { eventFields, previousOf } from "./calendarChanges";
import { withoutAbsent } from "./calendarPatch";
import { zonedIso } from "./calendarTime";

let tempCounter = 0;

/** A temporary id for an event created here, unique in the page. */
export function calendarNewId(): string {
  tempCounter += 1;
  return `tmp-${Date.now().toString(36)}-${tempCounter}`;
}

/** An occurrence's own bounds, as a change of it names them. */
export function occurrenceBounds(
  occurrence: CalendarOccurrence,
  timeZone: string,
): CalendarEventPatch {
  if (occurrence.allDay)
    return { start: occurrence.startDay, end: occurrence.endDay };
  return {
    start: zonedIso(occurrence.start, timeZone),
    end: zonedIso(occurrence.end, timeZone),
  };
}

const isRemoval = (change: CalendarChange) => change.kind === "delete";

function timesOf(
  bounds: CalendarEventPatch,
  change: CalendarChange,
): CalendarEventPatch {
  const patch = change.patch ?? {};
  const isWhole = isRemoval(change);
  const times: CalendarEventPatch = {};
  if ((isWhole || "start" in patch) && bounds.start !== undefined)
    times.start = bounds.start;
  if ((isWhole || "end" in patch) && bounds.end !== undefined)
    times.end = bounds.end;
  return times;
}

/** What completing a change reads. */
export interface CalendarCompleteInput {
  change: CalendarChange;
  /** The occurrence it was made on (a drag, the details). */
  occurrence?: CalendarOccurrence;
  /** The event it changes, when no occurrence is given. */
  event?: CalendarEvent;
  scope?: CalendarRecurringScope;
  timeZone: string;
}

/**
 * A change as the engine keeps it: the scope set, a `tempId` for a new
 * event, and `previous` holding every field it sets as it was (the whole
 * event for a removal). The caller's `previous` wins, but an occurrence of
 * a series keeps its own times, not the series'.
 */
export function completeChange(input: CalendarCompleteInput): CalendarChange {
  const { change, occurrence, scope } = input;
  const next: CalendarChange = { ...change, ...(scope && { scope }) };
  if (next.kind === "create") {
    next.tempId ??= calendarNewId();
    return next;
  }
  const event = occurrence?.event ?? input.event;
  if (!event) return next;
  if (next.revision === undefined && event.revision !== undefined)
    next.revision = event.revision;
  const own =
    occurrence && next.occurrence
      ? occurrenceBounds(occurrence, input.timeZone)
      : undefined;
  if (occurrence && own && next.scope === "occurrence" && !isRemoval(next))
    next.patch = withOwnTimes(next.patch, own, occurrence);
  const previous = isRemoval(next)
    ? eventFields(event)
    : previousOf(event, next.patch);
  let bounds: CalendarEventPatch = {};
  if (own) bounds = next.scope === "series" ? own : timesOf(own, next);
  next.previous = { ...previous, ...withoutAbsent(next.previous), ...bounds };
  return next;
}

function withOwnTimes(
  patch: CalendarEventPatch | undefined,
  own: CalendarEventPatch,
  occurrence: CalendarOccurrence,
): CalendarEventPatch {
  return {
    start: own.start,
    end: own.end,
    allDay: occurrence.allDay,
    ...patch,
  };
}
