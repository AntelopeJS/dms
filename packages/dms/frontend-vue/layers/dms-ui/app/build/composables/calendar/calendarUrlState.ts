import type { CalendarQuickFilter } from "../../../types/calendar.generated";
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

/** The page's query as the router holds it: a key may hold several values. */
export type CalendarPageQuery = Readonly<Record<string, QueryValue>>;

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

/** The first value of `key` in `query`, or `undefined` when absent. */
export function firstValue(
  query: CalendarPageQuery,
  key: string,
): string | undefined {
  if (!Object.hasOwn(query, key)) return undefined;
  const value = query[key];
  const single = Array.isArray(value) ? value[0] : value;
  return single ?? undefined;
}

const splitList = (text: string) => text.split(LIST_SEPARATOR).filter(Boolean);

const escapeItem = (item: string) =>
  item.replaceAll("%", "%25").replaceAll(LIST_SEPARATOR, "%2C");
const unescapeItem = (item: string) =>
  item.replaceAll("%2C", LIST_SEPARATOR).replaceAll("%25", "%");

/**
 * A list as one URL value: its items separated by commas. When an item holds a
 * comma, every item is escaped and the value starts with a comma, which tells
 * {@link readList} to unescape.
 */
function writeList(items: readonly string[]): string {
  if (!items.some((item) => item.includes(LIST_SEPARATOR)))
    return items.join(LIST_SEPARATOR);
  return items.map((item) => `${LIST_SEPARATOR}${escapeItem(item)}`).join("");
}

/**
 * The items of a list written with no escape. An `offered` item that holds a
 * comma is read whole, unless each of its parts is an offered item too.
 */
function readPlainList(text: string, offered: readonly string[]): string[] {
  const known = new Set(offered);
  const whole: string[] = [];
  let rest = `${LIST_SEPARATOR}${text}${LIST_SEPARATOR}`;
  for (const item of known) {
    const written = `${LIST_SEPARATOR}${item}${LIST_SEPARATOR}`;
    if (!rest.includes(written)) continue;
    if (item.split(LIST_SEPARATOR).every((part) => known.has(part))) continue;
    whole.push(item);
    rest = rest.replace(written, LIST_SEPARATOR);
  }
  return [...whole, ...splitList(rest)];
}

/** The items of a list {@link writeList} wrote, or of a link saved before it escaped commas. */
const readList = (text: string, offered: readonly string[]): string[] =>
  text.startsWith(LIST_SEPARATOR)
    ? splitList(text).map(unescapeItem)
    : readPlainList(text, offered);

/** What the block offers, which the URL's values are read against. */
export interface CalendarUrlOffer {
  viewIds: readonly string[];
  quickFilters: readonly CalendarQuickFilter[];
  /** The categories the block declares; the route may answer more. */
  categoryIds: readonly string[];
}

/**
 * The state the URL gives the calendar, over `defaults`. Only the views and
 * the quickFilters of `offer` are read; a `hidden` key that is empty shows
 * every category.
 */
export function readCalendarUrlState(
  query: CalendarPageQuery,
  componentId: string,
  defaults: Pick<CalendarUrlState, "view" | "date"> & Partial<CalendarUrlState>,
  offer: CalendarUrlOffer,
): CalendarUrlState {
  const read = (key: string) =>
    firstValue(query, calendarUrlKey(componentId, key));
  const view = read(URL_KEYS.view);
  const date = read(URL_KEYS.date);
  const hidden = read(URL_KEYS.hidden);
  const quickFilters: CalendarQuickFilterValues = {};
  for (const { field, options } of offer.quickFilters) {
    const value = read(`${QUICK_FILTER_PREFIX}${field}`);
    if (value)
      quickFilters[field] = readList(
        value,
        options.map((option) => option.value),
      );
  }
  return {
    view: view && offer.viewIds.includes(view) ? view : defaults.view,
    date: isDayKey(date) ? date : defaults.date,
    search: read(URL_KEYS.search) ?? "",
    quickFilters,
    hidden: hidden ? readList(hidden, offer.categoryIds) : [],
  };
}

/** The open event the URL names. */
export function readCalendarUrlEvent(
  query: CalendarPageQuery,
  componentId: string,
): string | undefined {
  return firstValue(query, calendarEventUrlKey(componentId)) || undefined;
}

/**
 * The URL keys of the state, each with its value or `undefined` to remove it
 * (at its default). Every quickFilter offered is listed, so one cleared leaves.
 */
export function calendarUrlEntries(
  componentId: string,
  state: CalendarUrlState,
  defaults: Pick<CalendarUrlState, "view" | "date"> & Partial<CalendarUrlState>,
  quickFilterFields: string[],
): CalendarUrlEntries {
  const key = (name: string) => calendarUrlKey(componentId, name);
  const entries: CalendarUrlEntries = {
    [key(URL_KEYS.view)]: state.view === defaults.view ? undefined : state.view,
    [key(URL_KEYS.date)]: state.date === defaults.date ? undefined : state.date,
    [key(URL_KEYS.search)]: state.search.trim() || undefined,
    [key(URL_KEYS.hidden)]: writeList(state.hidden) || undefined,
  };
  for (const id of quickFilterFields) {
    const values = pickedValues(state.quickFilters, id);
    entries[key(`${QUICK_FILTER_PREFIX}${id}`)] = values.length
      ? writeList(values)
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
