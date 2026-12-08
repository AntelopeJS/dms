import type { AgendaQuery } from "@antelopejs/interface-dms/base/full-agenda";
import type { AgendaEvent } from "@antelopejs/interface-dms/base/full-agenda-types";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";
import { z } from "zod";
import { own } from "./own";
import { addDays, dayOf, eventDays, knownZone } from "./time";

const SCALAR_VALUE = z.union([z.string(), z.number(), z.boolean()]);

/** The event field each facet of a page filters on, by facet id. */
export interface FacetFields {
  [facetId: string]: string;
}

/**
 * Whether an event shows in the days asked for, days of the zone the agenda
 * draws in (`timeZone`, the demo zone without it): an event at 01:00 in Brussels
 * is the evening before for a reader in New York. A recurring series is
 * answered once it has started, by the days of its own zone, with a day of
 * slack on each side because those days are not the reader's. The block
 * expands it for the days it draws.
 */
export function eventInRange(
  event: AgendaEvent,
  query: Pick<AgendaQuery, "from" | "to" | "timeZone">,
): boolean {
  if (event.recurrence) {
    const until = event.recurrence.until;
    const first = dayOf(event.start, knownZone(event.recurrence.timeZone));
    return (
      first <= addDays(query.to, 1) &&
      (!until || until >= addDays(query.from, -1))
    );
  }
  const days = eventDays(event.start, event.end, event.allDay, query.timeZone);
  return days.from <= query.to && days.to >= query.from;
}

function eventField(event: AgendaEvent, field: string): string[] {
  const builtIn = new Map<string, JsonValue | undefined>([
    ["calendarId", event.calendarId],
    ["location", event.location],
    ["status", event.status],
  ]);
  const value = builtIn.has(field)
    ? builtIn.get(field)
    : own(event.data ?? {}, field);
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((item) => {
    const scalar = SCALAR_VALUE.safeParse(item);
    return scalar.success ? [String(scalar.data)] : [];
  });
}

function searchableTexts(event: AgendaEvent): string[] {
  return [
    event.title,
    event.subtitle ?? "",
    event.location ?? "",
    event.description ?? "",
  ];
}

function eventMatches(
  event: AgendaEvent,
  query: AgendaQuery,
  facetFields: FacetFields,
): boolean {
  const facetsPass = Object.entries(query.facets).every(([id, picked]) => {
    const field = own(facetFields, id);
    if (!field) return true;
    return eventField(event, field).some((value) => picked.includes(value));
  });
  if (!facetsPass) return false;
  const search = query.search?.toLowerCase();
  if (!search) return true;
  return searchableTexts(event).some((text) =>
    text.toLowerCase().includes(search),
  );
}

/** The events of a list that show for a query: in range and matching. */
export function eventsFor(
  events: AgendaEvent[],
  query: AgendaQuery,
  facetFields: FacetFields = {},
): AgendaEvent[] {
  return events.filter(
    (event) =>
      eventInRange(event, query) && eventMatches(event, query, facetFields),
  );
}
