import type {
  CalendarEvent,
  CalendarQuickFilter,
} from "../../../types/calendar.generated";
import type { CalendarOccurrence } from "./calendarModel";
import { decodeEntities } from "./calendarIcs";

/** The choices picked per quickFilter id; an empty list filters nothing. */
export type CalendarQuickFilterValues = Record<string, string[]>;

/** The values picked in the quickFilter `id`, none when it has none. */
export const pickedValues = (
  values: CalendarQuickFilterValues,
  id: string,
): string[] => (Object.hasOwn(values, id) ? values[id] : undefined) ?? [];

const TAG_PATTERN = /<[^<>]*>/g;
const DIACRITICS = /\p{M}/gu;

/** Text as a search compares it: lower case, accents and HTML tags left out, entities read as their characters. */
export function searchText(text: string | undefined): string {
  if (!text) return "";
  return decodeEntities(text.replace(TAG_PATTERN, " "))
    .normalize("NFD")
    .replace(DIACRITICS, "")
    .toLowerCase();
}

/** Whether an event's title, subtitle, place or description holds every word of `query`. */
export function matchesSearch(event: CalendarEvent, query: string): boolean {
  const words = searchText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = [
    event.title,
    event.subtitle,
    event.location,
    event.description,
  ]
    .map(searchText)
    .join(" ");
  return words.every((word) => haystack.includes(word));
}

/** The values of an event a quickFilter reads: a field of its own, else of its `data`. */
export function quickFilterFieldValues(
  event: CalendarEvent,
  field: string,
): string[] {
  const own: unknown = Object.entries(event).find(
    ([key]) => key === field,
  )?.[1];
  const data = event.data ?? {};
  const value =
    own !== undefined
      ? own
      : Object.hasOwn(data, field)
        ? data[field]
        : undefined;
  if (value === undefined || value === null || value === "") return [];
  if (Array.isArray(value)) return value.map(String);
  return [String(value)];
}

/** Whether an event holds one of the values picked in each quickFilter (AND across quickFilters, OR within one). */
export function matchesQuickFilters(
  event: CalendarEvent,
  quickFilters: CalendarQuickFilter[],
  values: CalendarQuickFilterValues,
): boolean {
  return quickFilters.every((quickFilter) => {
    const picked = pickedValues(values, quickFilter.field);
    if (!picked.length) return true;
    const held = quickFilterFieldValues(event, quickFilter.field);
    return held.some((value) => picked.includes(value));
  });
}

/** Whether the legend shows an event: an event of no category always shows. */
export function isCategoryShown(
  event: CalendarEvent,
  hidden: ReadonlySet<string>,
): boolean {
  return !event.categoryId || !hidden.has(event.categoryId);
}

/** What the filters of the toolbar and the legend hold. */
export interface CalendarFilterState {
  search: string;
  quickFilters: CalendarQuickFilter[];
  quickFilterValues: CalendarQuickFilterValues;
  hiddenCategories: ReadonlySet<string>;
}

/** The occurrences the search and the quickFilters keep, the legend not applied. */
export function filterBySearchAndQuickFilters(
  occurrences: CalendarOccurrence[],
  state: CalendarFilterState,
): CalendarOccurrence[] {
  const hasQuickFilters = state.quickFilters.some(
    (quickFilter) =>
      pickedValues(state.quickFilterValues, quickFilter.field).length > 0,
  );
  if (!state.search.trim() && !hasQuickFilters) return occurrences;
  return occurrences.filter(
    (occurrence) =>
      matchesSearch(occurrence.event, state.search) &&
      matchesQuickFilters(
        occurrence.event,
        state.quickFilters,
        state.quickFilterValues,
      ),
  );
}

/** The occurrences per category id (the legend's counts). */
export function countByCategory(
  occurrences: CalendarOccurrence[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const occurrence of occurrences) {
    const id = occurrence.event.categoryId;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** The occurrences the legend shows. */
export function filterByLegend(
  occurrences: CalendarOccurrence[],
  hidden: ReadonlySet<string>,
): CalendarOccurrence[] {
  if (!hidden.size) return occurrences;
  return occurrences.filter((occurrence) =>
    isCategoryShown(occurrence.event, hidden),
  );
}
