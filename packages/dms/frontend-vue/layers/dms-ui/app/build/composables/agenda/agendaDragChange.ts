import type {
  AgendaChange,
  AgendaEventPatch,
} from "../../../types/full-agenda-save.generated";
import type { AgendaOccurrence, AgendaPlacement } from "./agendaModel";
import { zonedDayKey, zonedIso } from "./agendaTime";
import { lastDayOf } from "./agendaDragBasics";

/** The time fields of a placement, as the contract writes them. */
export function placementPatch(
  placement: AgendaPlacement,
  timeZone: string,
): AgendaEventPatch {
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

function previousPatch(occurrence: AgendaOccurrence): AgendaEventPatch {
  const { event } = occurrence;
  return {
    start: event.start,
    end: event.end ?? null,
    allDay: event.allDay ?? false,
  };
}

const eventId = (occurrence: AgendaOccurrence) =>
  occurrence.recurring?.seriesId ?? occurrence.event.id;

/** A copy of an event dragged from the column or row of one resource to another's. */
export interface AgendaResourceMove {
  from: string;
  to: string;
}

/** The resource ids with `move.from` replaced by `move.to`, and no id twice. */
export function movedResourceIds(
  ids: readonly string[],
  move: AgendaResourceMove,
): string[] {
  if (ids.includes(move.to)) return ids.filter((id) => id !== move.from);
  return ids.map((id) => (id === move.from ? move.to : id));
}

/** A move or resize of an occurrence to a placement, and for a move across resources, to its new resource. */
export function placementChange(
  occurrence: AgendaOccurrence,
  placement: AgendaPlacement,
  kind: "move" | "resize",
  timeZone: string,
  resourceMove?: AgendaResourceMove,
): AgendaChange {
  const patch = placementPatch(placement, timeZone);
  const previous = previousPatch(occurrence);
  if (resourceMove) {
    previous.resourceIds = occurrence.resourceIds;
    patch.resourceIds = movedResourceIds(occurrence.resourceIds, resourceMove);
  }
  const change: AgendaChange = {
    kind,
    id: eventId(occurrence),
    patch,
    previous,
  };
  if (occurrence.recurring) change.occurrence = occurrence.recurring.occurrence;
  return change;
}
