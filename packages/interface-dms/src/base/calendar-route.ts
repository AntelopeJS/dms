/**
 * The server side of the Calendar contract: what a module's `source.fetchUrl`
 * and `source.saveUrl` routes call to read what the block sends and to write a
 * change of a recurring event. `applyCalendarRecurringChange` and its types are
 * experimental and may change in any minor release. The types these helpers
 * take and return come from `@antelopejs/interface-dms/base/calendar`.
 *
 * @packageDocumentation
 */
import { HTTPResult } from "@antelopejs/interface-api";
import { z } from "zod";
import { limitBodyDepth } from "../utils/internal/body-depth";
import {
  CALENDAR_CHANGE_KINDS,
  type CalendarChange,
  type CalendarEvent,
  type CalendarEventData,
  type CalendarEventPatch,
  type CalendarRecurrence,
  type CalendarSaveRequest,
} from "./calendar-types";
import {
  addDays,
  addMinutes,
  dayOf,
  daysBetween,
  isCalendarDay,
  isDayKey,
  isExistingInstant,
  timeOf,
  wallMinutesBetween,
  zonedEnd,
  zonedInstant,
} from "./internal/calendar-time";
import { isTimeZone } from "./internal/calendar-values";
import { cutSeries } from "./internal/calendar-series";

/**
 * The query a `Calendar` sends its `source.fetchUrl`, read by
 * {@link readCalendarQuery}.
 */
export interface CalendarQuery {
  /** The first day shown, `YYYY-MM-DD`. */
  from: string;
  /** The last day shown, `YYYY-MM-DD`. */
  to: string;
  /** The id of the view shown. */
  view?: string;
  /** The IANA zone the calendar draws in. The days of `from` and `to` are days of that zone. */
  timeZone?: string;
  /** The search box's text, trimmed. Absent when it is empty. */
  search?: string;
  /** The values picked in each quick filter, by the field it filters. A quick filter with none picked is absent. */
  quickFilters: { [field: string]: string[] };
}

/** The params each `$dms.refusals.calendar` key fills its sentence with. */
interface CalendarRefusalParams {
  not_a_save_request: undefined;
  day_invalid: { name: string; text: string };
  time_zone_invalid: { text: string };
}

const HTTP_BAD_REQUEST = 400;
const QUICK_FILTER_PREFIX = "quickFilter_";
const LIST_SEPARATOR = ",";
const DEFAULT_START = "09:00";
const DEFAULT_MINUTES = 60;
const DAYS_PER_WEEK = 7;

function refuse<Key extends keyof CalendarRefusalParams>(
  key: Key,
  params: CalendarRefusalParams[Key],
): never {
  throw new HTTPResult(HTTP_BAD_REQUEST, {
    message: `$dms.refusals.calendar.${key}`,
    params,
  });
}

function readDay(query: URLSearchParams, name: string): string {
  const text = query.get(name) ?? "";
  if (!isCalendarDay(text)) refuse("day_invalid", { name, text });
  return text;
}

function readTimeZone(query: URLSearchParams): string | undefined {
  const text = query.get("tz");
  if (!text) return undefined;
  if (!isTimeZone(text)) refuse("time_zone_invalid", { text });
  return text;
}

function readQuickFilters(
  query: URLSearchParams,
): CalendarQuery["quickFilters"] {
  const quickFilters: CalendarQuery["quickFilters"] = {};
  for (const [name, text] of query.entries()) {
    if (!name.startsWith(QUICK_FILTER_PREFIX)) continue;
    const picked = text.split(LIST_SEPARATOR).filter(Boolean);
    if (picked.length) {
      quickFilters[name.slice(QUICK_FILTER_PREFIX.length)] = picked;
    }
  }
  return quickFilters;
}

/**
 * Reads the query a `Calendar` sends its `source.fetchUrl`: the days shown,
 * the view, the zone, the search (`q`) and the picked values of each quick
 * filter (`quickFilter_<field>`). A route hands it to its own lookup.
 *
 * `from` and `to` are required, as the block always sends them. A missing
 * day, a day that is not `YYYY-MM-DD` on the calendar, and a `tz` that is no
 * IANA zone are refused with a 400.
 *
 * @example
 * ```typescript
 * @Get("events")
 * list(@Context() ctx: RequestContext): CalendarData {
 *   const { from, to, search } = readCalendarQuery(ctx.url.searchParams);
 *   return { events: findMeetings({ from, to, search }) };
 * }
 * ```
 */
export function readCalendarQuery(query: URLSearchParams): CalendarQuery {
  const from = readDay(query, "from");
  const to = readDay(query, "to");
  const view = query.get("view");
  const timeZone = readTimeZone(query);
  const search = query.get("q")?.trim();
  return {
    from,
    to,
    ...(view && { view }),
    ...(timeZone && { timeZone }),
    ...(search && { search }),
    quickFilters: readQuickFilters(query),
  };
}

const calendarDay = z.string().refine(isCalendarDay);
const calendarMoment = z
  .string()
  .refine((text) => isCalendarDay(text) || isExistingInstant(text));

const CalendarEventPatchSchema = z.object({
  title: z.string().optional(),
  start: calendarMoment.optional(),
  end: calendarMoment.nullable().optional(),
  allDay: z.boolean().optional(),
  categoryId: z.string().nullable().optional(),
  resourceIds: z.array(z.string()).optional(),
  location: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  data: z.record(z.string(), z.json()).optional(),
}) satisfies z.ZodType<CalendarEventPatch>;

const CalendarChangeSchema = z
  .object({
    kind: z.enum(CALENDAR_CHANGE_KINDS),
    id: z.string().optional(),
    tempId: z.string().optional(),
    patch: CalendarEventPatchSchema.optional(),
    previous: CalendarEventPatchSchema.optional(),
    occurrence: calendarDay.optional(),
    scope: z.enum(["occurrence", "series"]).optional(),
    revision: z.string().optional(),
  })
  .refine((change) => change.kind === "create" || change.id !== undefined);

const CalendarSaveRequestSchema = z.preprocess(
  limitBodyDepth,
  z.object({
    changes: z.array(CalendarChangeSchema),
    from: calendarDay,
    to: calendarDay,
    view: z.string(),
    force: z.boolean().optional(),
    overwrite: z.boolean().optional(),
    conflicts: z.enum(["overwrite", "detect"]).optional(),
  }),
) satisfies z.ZodType<CalendarSaveRequest>;

/**
 * Reads the body a `Calendar` posts to its `source.saveUrl`. A body that is no
 * save request is refused with a 400: a change of an unknown kind, a change
 * other than `create` with no `id`, an `occurrence` that is no calendar day, a
 * `start` or an `end` that is neither a day nor an ISO instant with its offset,
 * an unknown `scope` or `conflicts` mode, a `data` value JSON cannot carry, or
 * arrays and objects nested more than 64 levels deep.
 *
 * @example
 * ```typescript
 * @Post("save")
 * save(@JSONBody() body: unknown): CalendarSaveResponse {
 *   const request = readCalendarSaveRequest(body);
 *   return writeMeetings(request);
 * }
 * ```
 */
export function readCalendarSaveRequest(body: unknown): CalendarSaveRequest {
  const parsed = CalendarSaveRequestSchema.safeParse(body);
  if (!parsed.success) refuse("not_a_save_request", undefined);
  return parsed.data;
}

/**
 * Whether a save route must answer a conflict for `change` instead of writing
 * it. That is so when the request has `conflicts: "detect"`, does not set
 * `overwrite`, and the `revision` the user saw is not the one of `current`,
 * the event as the route stores it now. A change with no `revision` is never
 * a conflict: the user saw an event that had none. `force` plays no part: it
 * means the user accepted the route's `confirm` question.
 *
 * @example
 * ```typescript
 * if (isCalendarConflict(request, change, stored)) {
 *   conflicts.push({ index, current: stored });
 * }
 * ```
 */
export function isCalendarConflict(
  request: CalendarSaveRequest,
  change: CalendarChange,
  current: Pick<CalendarEvent, "revision">,
): boolean {
  return (
    request.conflicts === "detect" &&
    !request.overwrite &&
    change.revision !== undefined &&
    change.revision !== current.revision
  );
}

const CLEARABLE_FIELDS = [
  "end",
  "categoryId",
  "location",
  "description",
] as const;

function mergeData(
  data: CalendarEventData | undefined,
  patch: CalendarEventData,
): CalendarEventData {
  const merged: CalendarEventData = { ...data, ...patch };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete merged[key];
  }
  return merged;
}

/**
 * The event with the fields of a change's `patch` set. A field the patch
 * leaves out is kept, and a field set to `null` is cleared. `data` is merged
 * key by key, and a key set to `null` is cleared.
 */
export function applyCalendarPatch(
  event: CalendarEvent,
  patch: CalendarEventPatch = {},
): CalendarEvent {
  const { data, end, categoryId, location, description, ...always } = patch;
  const next: CalendarEvent = {
    ...event,
    ...always,
    ...(end != null && { end }),
    ...(categoryId != null && { categoryId }),
    ...(location != null && { location }),
    ...(description != null && { description }),
    ...(data && { data: mergeData(event.data, data) }),
  };
  for (const field of CLEARABLE_FIELDS) {
    if (patch[field] === null) delete next[field];
  }
  return next;
}

/**
 * What {@link applyCalendarRecurringChange} needs beyond the series and the
 * change.
 *
 * @experimental
 */
export interface CalendarRecurringOptions {
  /**
   * The id of the event the change splits off: the occurrence changed or
   * kept alone, or the days of the series before `changeableFrom`.
   */
  id: string;
  /** The zone of the series when its `recurrence` names none: the block's `time.zone`. */
  timeZone: string;
  /**
   * The first day (`YYYY-MM-DD`) a change of the whole series may alter. The
   * days before it are history: they split off as a series of their own,
   * under `id`, and the series keeps its id from that day on. Absent, a
   * change of the series alters every day of it.
   */
  changeableFrom?: string;
}

/**
 * The events a change of a recurring event writes, and the ids it removes.
 *
 * @experimental
 */
export interface CalendarRecurringWrite {
  /** The series as the change leaves it, and the event split off from it. */
  events: CalendarEvent[];
  /**
   * The id of the series, or of an event that does not recur, when the change
   * deletes it. Else empty.
   */
  removed: string[];
}

interface Occurrence {
  start: string;
  end?: string;
}

function isAllDay(event: Pick<CalendarEvent, "allDay" | "start">): boolean {
  return !!event.allDay || isDayKey(event.start);
}

function occurrenceOn(
  series: CalendarEvent,
  day: string,
  zone: string,
): Occurrence {
  if (isAllDay(series)) {
    if (!series.end) return { start: day };
    return {
      start: day,
      end: addDays(day, daysBetween(series.start, series.end)),
    };
  }
  const time = timeOf(series.start, zone);
  const start = zonedInstant(day, time, zone);
  if (!series.end) return { start };
  const length = wallMinutesBetween(series.start, series.end, zone);
  return { start, end: zonedEnd(day, time, length, zone) };
}

function withException(series: CalendarEvent, day: string): CalendarEvent {
  const recurrence = series.recurrence;
  if (!recurrence) return series;
  const exceptions = recurrence.exceptions ?? [];
  if (exceptions.includes(day)) return series;
  return {
    ...series,
    recurrence: { ...recurrence, exceptions: [...exceptions, day] },
  };
}

function occurrenceEvent(
  series: CalendarEvent,
  day: string,
  id: string,
  zone: string,
): CalendarEvent {
  const { recurrence: _recurrence, end: _end, ...single } = series;
  return { ...single, ...occurrenceOn(series, day, zone), id };
}

function keepsItsDays(series: CalendarEvent): boolean {
  return (
    series.recurrence?.frequency === "weekly" &&
    (series.recurrence.weekdays?.length ?? 0) > 1
  );
}

function rotateWeekdays(weekdays: number[], days: number): number[] {
  const turn = ((days % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK;
  return weekdays.map((weekday) => (weekday + turn) % DAYS_PER_WEEK);
}

function shiftedRecurrence(
  recurrence: CalendarRecurrence | undefined,
  days: number,
): CalendarRecurrence | undefined {
  if (!recurrence || !days) return recurrence;
  const { weekdays, exceptions, until } = recurrence;
  return {
    ...recurrence,
    ...(weekdays && { weekdays: rotateWeekdays(weekdays, days) }),
    ...(exceptions && {
      exceptions: exceptions.map((day) => addDays(day, days)),
    }),
    ...(until && { until: addDays(until, days) }),
  };
}

function lastDayOf(end: string, zone: string): string {
  return isDayKey(end) ? end : dayOf(addMinutes(end, -1, zone), zone);
}

interface SeriesBounds {
  start: string;
  end?: string;
  allDay?: boolean;
}

function allDayBounds(
  occurrence: Occurrence,
  patch: CalendarEventPatch,
  zone: string,
): [string, string | undefined] {
  const first = dayOf(patch.start ?? occurrence.start, zone);
  if (patch.end === null) return [first, undefined];
  if (patch.end) return [first, lastDayOf(patch.end, zone)];
  if (!occurrence.end) return [first, undefined];
  const length = daysBetween(
    dayOf(occurrence.start, zone),
    lastDayOf(occurrence.end, zone),
  );
  return [first, addDays(first, length)];
}

function movedBounds(
  series: CalendarEvent,
  occurrence: Occurrence,
  patch: CalendarEventPatch,
  firstDay: string,
  zone: string,
): SeriesBounds {
  const toAllDay =
    patch.allDay === true || (patch.allDay !== false && isAllDay(series));
  if (toAllDay) {
    const [first, last] = allDayBounds(occurrence, patch, zone);
    const end =
      last === undefined
        ? undefined
        : addDays(firstDay, daysBetween(first, last));
    return { start: firstDay, end, allDay: true };
  }
  if (isDayKey(patch.start ?? occurrence.start)) {
    const start = zonedInstant(firstDay, DEFAULT_START, zone);
    return { start, end: addMinutes(start, DEFAULT_MINUTES, zone) };
  }
  const start = patch.start ?? occurrence.start;
  const time = timeOf(start, zone);
  const seriesStart = zonedInstant(firstDay, time, zone);
  if (patch.end === null) return { start: seriesStart };
  const sentLength = patch.end
    ? wallMinutesBetween(start, patch.end, zone)
    : undefined;
  const ownLength = occurrence.end
    ? wallMinutesBetween(occurrence.start, occurrence.end, zone)
    : undefined;
  const length = sentLength ?? ownLength;
  return {
    start: seriesStart,
    end:
      length === undefined ? undefined : zonedEnd(firstDay, time, length, zone),
  };
}

function changedSeries(
  series: CalendarEvent,
  change: CalendarChange,
  day: string,
  zone: string,
): CalendarEvent {
  const occurrence = occurrenceOn(series, day, zone);
  const { start, end, allDay, ...fields } = change.patch ?? {};
  const movedDays = start ? daysBetween(day, dayOf(start, zone)) : 0;
  const dayShift = keepsItsDays(series) ? 0 : movedDays;
  const firstDay = addDays(dayOf(series.start, zone), dayShift);
  const { end: newEnd, ...bounds } = movedBounds(
    series,
    occurrence,
    { start, end, allDay },
    firstDay,
    zone,
  );
  const {
    end: _end,
    allDay: _allDay,
    ...rest
  } = applyCalendarPatch(series, fields);
  return {
    ...rest,
    ...bounds,
    ...(newEnd !== undefined && { end: newEnd }),
    recurrence: shiftedRecurrence(series.recurrence, dayShift),
  };
}

interface SeriesSplit {
  /** The days before the cut, under the split-off id. Absent when the series starts on or after it. */
  history?: CalendarEvent;
  /** The days from the cut, under the series' id. Absent when the series ended before it. */
  rest?: CalendarEvent;
}

function splitSeries(
  series: CalendarEvent,
  recurrence: CalendarRecurrence,
  from: string,
  options: CalendarRecurringOptions,
  zone: string,
): SeriesSplit {
  const cut = cutSeries(dayOf(series.start, zone), recurrence, from);
  if (cut.before === 0) return { rest: series };
  const { exceptions, count } = recurrence;
  const history: CalendarEvent = {
    ...series,
    id: options.id,
    recurrence: {
      ...recurrence,
      until: addDays(from, -1),
      ...(exceptions && {
        exceptions: exceptions.filter((day) => day < from),
      }),
    },
  };
  if (cut.first === undefined) return { history };
  const { end: _end, ...single } = series;
  return {
    history,
    rest: {
      ...single,
      ...occurrenceOn(series, cut.first, zone),
      recurrence: {
        ...recurrence,
        ...(exceptions && {
          exceptions: exceptions.filter((day) => day >= from),
        }),
        ...(count !== undefined && { count: count - cut.before }),
      },
    },
  };
}

function seriesWrite(
  series: CalendarEvent,
  recurrence: CalendarRecurrence,
  change: CalendarChange,
  day: string,
  options: CalendarRecurringOptions,
): CalendarRecurringWrite {
  const zone = recurrence.timeZone ?? options.timeZone;
  const { history, rest } = options.changeableFrom
    ? splitSeries(series, recurrence, options.changeableFrom, options, zone)
    : { history: undefined, rest: series };
  if (!rest) return { events: [], removed: [] };
  const kept = history ? [history] : [];
  if (change.kind === "delete") return { events: kept, removed: [rest.id] };
  return {
    events: [changedSeries(rest, change, day, zone), ...kept],
    removed: [],
  };
}

/**
 * The events a save route writes for a change of a recurring event, and the
 * ids it removes. The change names the occurrence by the day it starts
 * (`occurrence`) and says whether it edits that day alone or the whole series
 * (`scope`).
 *
 * - `scope: "occurrence"`, the default: the series gets the day in its
 *   `recurrence.exceptions`. Unless the change is a `delete`, the occurrence
 *   becomes an event of its own, under `options.id`, with the change applied.
 * - `scope: "series"`: the series is changed as a whole. A move by days moves
 *   every day of it, and a new time of day applies to each. A `delete`
 *   removes it. With `options.changeableFrom`, only the days from that day on
 *   change, and the days before it are kept as a series under `options.id`.
 *
 * When `changeableFrom` falls after the series' last day, nothing of it is
 * left to change: the answer holds no event and no id, and the route refuses
 * the change.
 *
 * Days are days of `recurrence.timeZone`, else of `options.timeZone`.
 * `series` is the event as the route stores it, with its `recurrence`. An
 * event with no `recurrence` gets the change as one event: patched, or
 * removed by a `delete`.
 *
 * @experimental
 *
 * @example
 * ```typescript
 * const stored = findEvent(change.id);
 * if (change.occurrence && stored.recurrence) {
 *   const { events, removed } = applyCalendarRecurringChange(stored, change, {
 *     id: newEventId(),
 *     timeZone: "Europe/Brussels",
 *   });
 *   events.forEach(writeEvent);
 *   removed.forEach(deleteEvent);
 * }
 * ```
 */
export function applyCalendarRecurringChange(
  series: CalendarEvent,
  change: CalendarChange,
  options: CalendarRecurringOptions,
): CalendarRecurringWrite {
  const { recurrence } = series;
  if (!recurrence) {
    if (change.kind === "delete") return { events: [], removed: [series.id] };
    return { events: [applyCalendarPatch(series, change.patch)], removed: [] };
  }
  const zone = recurrence.timeZone ?? options.timeZone;
  const day = change.occurrence ?? dayOf(series.start, zone);
  if (change.scope === "series") {
    return seriesWrite(series, recurrence, change, day, options);
  }
  const kept = withException(series, day);
  if (change.kind === "delete") return { events: [kept], removed: [] };
  const detached = applyCalendarPatch(
    occurrenceEvent(series, day, options.id, zone),
    change.patch,
  );
  return { events: [kept, detached], removed: [] };
}
