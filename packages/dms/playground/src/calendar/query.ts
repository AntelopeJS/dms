import type { CalendarEvent } from "@antelopejs/interface-dms/base/calendar";
import type { CalendarQuery } from "@antelopejs/interface-dms/base/calendar-route";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";
import { z } from "zod";
import { ownEntry } from "../own-entry";
import { addDays, dayOf, eventDays } from "./time";

const SCALAR_VALUE = z.union([z.string(), z.number(), z.boolean()]);

/**
 * Whether an event shows in the days asked for, days of the zone the calendar
 * draws in (`timeZone`, the demo zone without it): an event at 01:00 in Brussels
 * is the evening before for a reader in New York. A recurring series is
 * answered once it has started, by the days of its own zone, with a day of
 * slack on each side because those days are not the reader's. The block
 * expands it for the days it draws.
 */
export function eventInRange(
  event: CalendarEvent,
  query: Pick<CalendarQuery, "from" | "to" | "timeZone">,
): boolean {
  if (event.recurrence) {
    const until = event.recurrence.until;
    const first = dayOf(event.start, event.recurrence.timeZone);
    return (
      first <= addDays(query.to, 1) &&
      (!until || until >= addDays(query.from, -1))
    );
  }
  const days = eventDays(event.start, event.end, event.allDay, query.timeZone);
  return days.from <= query.to && days.to >= query.from;
}

function eventField(event: CalendarEvent, field: string): string[] {
  const builtIn = new Map<string, JsonValue | undefined>([
    ["categoryId", event.categoryId],
    ["location", event.location],
    ["status", event.status],
  ]);
  const value = builtIn.has(field)
    ? builtIn.get(field)
    : ownEntry(event.data ?? {}, field);
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((item) => {
    const scalar = SCALAR_VALUE.safeParse(item);
    return scalar.success ? [String(scalar.data)] : [];
  });
}

function searchableTexts(event: CalendarEvent): string[] {
  return [
    event.title,
    event.subtitle ?? "",
    event.location ?? "",
    event.description ?? "",
  ];
}

function eventMatches(event: CalendarEvent, query: CalendarQuery): boolean {
  const quickFiltersPass = Object.entries(query.quickFilters).every(
    ([field, picked]) =>
      eventField(event, field).some((value) => picked.includes(value)),
  );
  if (!quickFiltersPass) return false;
  const search = query.search?.toLowerCase();
  if (!search) return true;
  return searchableTexts(event).some((text) =>
    text.toLowerCase().includes(search),
  );
}

/** The events of a list that show for a query: in range and matching. */
export function eventsFor(
  events: CalendarEvent[],
  query: CalendarQuery,
): CalendarEvent[] {
  return events.filter(
    (event) => eventInRange(event, query) && eventMatches(event, query),
  );
}
