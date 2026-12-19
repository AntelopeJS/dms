import type { CalendarDayKey } from "./calendarModel";
import {
  pickedValues,
  type CalendarQuickFilterValues,
} from "./calendarFilters";
import { isDayKey } from "./calendarTime";

const URL_KEYS = {
  view: "view",
  date: "date",
  search: "q",
  hidden: "hidden",
  event: "event",
} as const;

const QUICK_FILTER_PREFIX = "quickFilter_";
const LIST_SEPARATOR = ",";

type QueryValue = string | null | undefined | Array<string | null>;

type UrlQuery = Readonly<Record<string, QueryValue>>;

/** The URL keys a calendar writes, each with its value or `undefined` to remove it. */
export interface CalendarUrlEntries {
  [key: string]: string | undefined;
}

/** What a calendar keeps in the URL. */
export interface CalendarUrlState {
  view: string;
  date: CalendarDayKey;
  search: string;
  quickFilters: CalendarQuickFilterValues;
  /** The categories unchecked in the legend. */
  hidden: string[];
}

/** The URL key of `key` for the calendar `componentId`. */
export function calendarUrlKey(componentId: string, key: string): string {
  return `${componentId}.${key}`;
}

/** The URL key of the event a calendar's details have open. */
export function calendarEventUrlKey(componentId: string): string {
  return calendarUrlKey(componentId, URL_KEYS.event);
}

function firstValue(query: UrlQuery, key: string): string | undefined {
  if (!Object.hasOwn(query, key)) return undefined;
  const value = query[key];
  const single = Array.isArray(value) ? value[0] : value;
  return single ?? undefined;
}

const splitList = (text: string) => text.split(LIST_SEPARATOR).filter(Boolean);

/**
 * The state the URL gives the calendar, over `defaults`. Only views of
 * `viewIds` and quickFilters of `quickFilterFields` are read; a `hidden` key that is empty
 * shows every category.
 */
export function readCalendarUrlState(
  query: UrlQuery,
  componentId: string,
  defaults: CalendarUrlState,
  viewIds: string[],
  quickFilterFields: string[],
): CalendarUrlState {
  const read = (key: string) =>
    firstValue(query, calendarUrlKey(componentId, key));
  const view = read(URL_KEYS.view);
  const date = read(URL_KEYS.date);
  const hidden = read(URL_KEYS.hidden);
  const quickFilters: CalendarQuickFilterValues = { ...defaults.quickFilters };
  for (const id of quickFilterFields) {
    const value = read(`${QUICK_FILTER_PREFIX}${id}`);
    if (value) quickFilters[id] = splitList(value);
  }
  return {
    view: view && viewIds.includes(view) ? view : defaults.view,
    date: isDayKey(date) ? date : defaults.date,
    search: read(URL_KEYS.search) ?? defaults.search,
    quickFilters,
    hidden: hidden === undefined ? defaults.hidden : splitList(hidden),
  };
}

/** The open event the URL names. */
export function readCalendarUrlEvent(
  query: UrlQuery,
  componentId: string,
): string | undefined {
  return firstValue(query, calendarEventUrlKey(componentId)) || undefined;
}

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * The URL keys of the state, each with its value or `undefined` to remove it
 * (at its default). Every quickFilter offered is listed, so one cleared leaves.
 */
export function calendarUrlEntries(
  componentId: string,
  state: CalendarUrlState,
  defaults: CalendarUrlState,
  quickFilterFields: string[],
): CalendarUrlEntries {
  const key = (name: string) => calendarUrlKey(componentId, name);
  const entries: CalendarUrlEntries = {
    [key(URL_KEYS.view)]: state.view === defaults.view ? undefined : state.view,
    [key(URL_KEYS.date)]: state.date === defaults.date ? undefined : state.date,
    [key(URL_KEYS.search)]: state.search.trim() || undefined,
    [key(URL_KEYS.hidden)]: sameList(state.hidden, defaults.hidden)
      ? undefined
      : state.hidden.join(LIST_SEPARATOR),
  };
  for (const id of quickFilterFields) {
    const values = pickedValues(state.quickFilters, id);
    entries[key(`${QUICK_FILTER_PREFIX}${id}`)] = values.length
      ? values.join(LIST_SEPARATOR)
      : undefined;
  }
  return entries;
}

/**
 * Writes the entries in the browser's URL in place: no visit and no history
 * entry. Nothing on a server render.
 */
export function writeCalendarUrlEntries(
  entries: Record<string, string | undefined>,
): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (url.href === window.location.href) return;
  window.history.replaceState(window.history.state, "", url);
}
