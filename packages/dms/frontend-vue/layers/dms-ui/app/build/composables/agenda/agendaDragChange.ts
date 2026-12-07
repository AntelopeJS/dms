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

/** The fields a move or resize changes, as they were. */
function previousPatch(occurrence: AgendaOccurrence): AgendaEventPatch {
  const { event } = occurrence;
  return {
    start: event.start,
    end: event.end ?? null,
    allDay: event.allDay ?? false,
  };
}

/** The id a change names: the series of a recurring occurrence. */
const eventId = (occurrence: AgendaOccurrence) =>
  occurrence.recurring?.seriesId ?? occurrence.event.id;

/** A move or resize of an occurrence to a placement. */
export function placementChange(
  occurrence: AgendaOccurrence,
  placement: AgendaPlacement,
  kind: "move" | "resize",
  timeZone: string,
): AgendaChange {
  const change: AgendaChange = {
    kind,
    id: eventId(occurrence),
    patch: placementPatch(placement, timeZone),
    previous: previousPatch(occurrence),
  };
  if (occurrence.recurring) change.occurrence = occurrence.recurring.occurrence;
  return change;
}
