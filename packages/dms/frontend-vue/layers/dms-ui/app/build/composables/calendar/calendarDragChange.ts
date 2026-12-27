import type {
  CalendarChange,
  CalendarEventPatch,
} from "../../../types/calendar.generated";
import type { CalendarOccurrence, CalendarPlacement } from "./calendarModel";
import { isDayKey, zonedDayKey, zonedIso } from "./calendarTime";
import { lastDayOf } from "./calendarDragBasics";

/** The time fields of a placement, as the contract writes them. */
export function placementPatch(
  placement: CalendarPlacement,
  timeZone: string,
): CalendarEventPatch {
  const times = placement.allDay
    ? {
        start: zonedDayKey(placement.start, timeZone),
        end: lastDayOf(placement, timeZone),
      }
    : {
        start: zonedIso(placement.start, timeZone),
        end: zonedIso(placement.end, timeZone),
      };
  return { ...times, allDay: placement.allDay };
}

function previousPatch(occurrence: CalendarOccurrence): CalendarEventPatch {
  const { event } = occurrence;
  return {
    start: event.start,
    end: event.end ?? null,
    allDay: event.allDay ?? isDayKey(event.start),
  };
}

const eventId = (occurrence: CalendarOccurrence) =>
  occurrence.recurring?.seriesId ?? occurrence.event.id;

/** A copy of an event dragged from the column or row of one resource to another's. */
export interface CalendarResourceMove {
  from: string;
  to: string;
}

/** The resource ids with `move.from` replaced by `move.to`, and no id twice. */
export function movedResourceIds(
  ids: readonly string[],
  move: CalendarResourceMove,
): string[] {
  if (ids.includes(move.to)) return ids.filter((id) => id !== move.from);
  return ids.map((id) => (id === move.from ? move.to : id));
}

/** A move or resize of an occurrence to a placement, and for a move across resources, to its new resource. */
export function placementChange(
  occurrence: CalendarOccurrence,
  placement: CalendarPlacement,
  kind: "move" | "resize",
  timeZone: string,
  resourceMove?: CalendarResourceMove,
): CalendarChange {
  const patch = placementPatch(placement, timeZone);
  const previous = previousPatch(occurrence);
  if (resourceMove) {
    previous.resourceIds = occurrence.resourceIds;
    patch.resourceIds = movedResourceIds(occurrence.resourceIds, resourceMove);
  }
  const change: CalendarChange = {
    kind,
    id: eventId(occurrence),
    patch,
    previous,
  };
  if (occurrence.recurring) change.occurrence = occurrence.recurring.occurrence;
  return change;
}
