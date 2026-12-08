/**
 * The server side of the FullAgenda contract: what a module's `fetchUrl` and
 * `saveUrl` routes call to read what the block sends and to write a change of
 * a recurring event.
 *
 * @packageDocumentation
 */
import { HTTPResult } from "@antelopejs/interface-api";
import { z } from "zod";
import {
  AGENDA_CHANGE_KINDS,
  type AgendaChange,
  type AgendaEventPatch,
  type AgendaSaveRequest,
} from "./full-agenda-save";
import type {
  AgendaEvent,
  AgendaEventData,
  AgendaRecurrence,
} from "./full-agenda-types";
import { isTimeZone } from "./internal/full-agenda-schema";
import {
  addDays,
  addMinutes,
  dayOf,
  daysBetween,
  isCalendarDay,
  isDayKey,
  minutesBetween,
  timeOf,
  zonedInstant,
} from "./full-agenda-time";
import { cutSeries } from "./internal/full-agenda-series";

/**
 * The query a `FullAgenda` sends its `fetchUrl`, read by
 * {@link readAgendaQuery}.
 */
export interface AgendaQuery {
  /** The first day shown, `YYYY-MM-DD`. */
  from: string;
  /** The last day shown, `YYYY-MM-DD`. */
  to: string;
  /** The id of the view shown. */
  view?: string;
  /** The IANA zone the agenda draws in. The days of `from` and `to` are days of that zone. */
  timeZone?: string;
  /** The search box's text, trimmed. Absent when it is empty. */
  search?: string;
  /** The values picked in each facet, by facet id. A facet with none picked is absent. */
  facets: { [facetId: string]: string[] };
}

/** The params each `$dms.refusals.agenda` key fills its sentence with. */
interface AgendaRefusalParams {
  not_a_save_request: undefined;
  day_invalid: { name: string; text: string };
  time_zone_invalid: { text: string };
}

const HTTP_BAD_REQUEST = 400;
const FACET_PREFIX = "facet_";
const LIST_SEPARATOR = ",";
const DEFAULT_START = "09:00";
const DEFAULT_MINUTES = 60;
const DAYS_PER_WEEK = 7;

function refuse<Key extends keyof AgendaRefusalParams>(
  key: Key,
  params: AgendaRefusalParams[Key],
): never {
  throw new HTTPResult(HTTP_BAD_REQUEST, {
    message: `$dms.refusals.agenda.${key}`,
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

function readFacets(query: URLSearchParams): AgendaQuery["facets"] {
  const facets: AgendaQuery["facets"] = {};
  for (const [name, text] of query.entries()) {
    if (!name.startsWith(FACET_PREFIX)) continue;
    const picked = text.split(LIST_SEPARATOR).filter(Boolean);
    if (picked.length) facets[name.slice(FACET_PREFIX.length)] = picked;
  }
  return facets;
}

/**
 * Reads the query a `FullAgenda` sends its `fetchUrl`: the days shown, the
 * view, the zone, the search (`q`) and the picked values of each facet
 * (`facet_<id>`). A route hands it to its own lookup.
 *
 * `from` and `to` are required, as the block always sends them. A missing
 * day, a day that is not `YYYY-MM-DD` on the calendar, and a `tz` that is no
 * IANA zone are refused with a 400.
 *
 * @example
 * ```typescript
 * @Get("events")
 * list(@Context() ctx: RequestContext): AgendaData {
 *   const { from, to, search } = readAgendaQuery(ctx.url.searchParams);
 *   return { events: findMeetings({ from, to, search }) };
 * }
 * ```
 */
export function readAgendaQuery(query: URLSearchParams): AgendaQuery {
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
    facets: readFacets(query),
  };
}

const calendarDay = z.string().refine(isCalendarDay);

const AgendaEventPatchSchema = z.object({
  title: z.string().optional(),
  start: z.string().optional(),
  end: z.string().nullable().optional(),
  allDay: z.boolean().optional(),
  calendarId: z.string().nullable().optional(),
  resourceIds: z.array(z.string()).optional(),
  location: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  data: z.record(z.string(), z.json()).optional(),
}) satisfies z.ZodType<AgendaEventPatch>;

const AgendaChangeSchema = z
  .object({
    kind: z.enum(AGENDA_CHANGE_KINDS),
    id: z.string().optional(),
    tempId: z.string().optional(),
    patch: AgendaEventPatchSchema.optional(),
    previous: AgendaEventPatchSchema.optional(),
    occurrence: calendarDay.optional(),
    scope: z.enum(["occurrence", "series"]).optional(),
    revision: z.string().optional(),
  })
  .refine((change) => change.kind === "create" || change.id !== undefined);

const AgendaSaveRequestSchema = z.object({
  changes: z.array(AgendaChangeSchema),
  from: calendarDay,
  to: calendarDay,
  view: z.string(),
  force: z.boolean().optional(),
  overwrite: z.boolean().optional(),
  conflicts: z.enum(["overwrite", "detect"]).optional(),
}) satisfies z.ZodType<AgendaSaveRequest>;

/**
 * Reads the body a `FullAgenda` posts to its `saveUrl`. A body that is no
 * save request is refused with a 400: a change of an unknown kind, a change
 * other than `create` with no `id`, an `occurrence` that is no calendar day,
 * an unknown `scope` or `conflicts` mode, or a `data` value JSON cannot
 * carry.
 *
 * @example
 * ```typescript
 * @Post("save")
 * save(@JSONBody() body: unknown): AgendaSaveResponse {
 *   const request = readAgendaSaveRequest(body);
 *   return writeMeetings(request);
 * }
 * ```
 */
export function readAgendaSaveRequest(body: unknown): AgendaSaveRequest {
  const parsed = AgendaSaveRequestSchema.safeParse(body);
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
 * if (isAgendaConflict(request, change, stored)) {
 *   conflicts.push({ index, current: stored });
 * }
 * ```
 */
export function isAgendaConflict(
  request: AgendaSaveRequest,
  change: AgendaChange,
  current: Pick<AgendaEvent, "revision">,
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
  "calendarId",
  "location",
  "description",
] as const;

function mergeData(
  data: AgendaEventData | undefined,
  patch: AgendaEventData,
): AgendaEventData {
  const merged: AgendaEventData = { ...data, ...patch };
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
export function applyAgendaPatch(
  event: AgendaEvent,
  patch: AgendaEventPatch = {},
): AgendaEvent {
  const { data, end, calendarId, location, description, ...always } = patch;
  const next: AgendaEvent = {
    ...event,
    ...always,
    ...(end != null && { end }),
    ...(calendarId != null && { calendarId }),
    ...(location != null && { location }),
    ...(description != null && { description }),
    ...(data && { data: mergeData(event.data, data) }),
  };
  for (const field of CLEARABLE_FIELDS) {
    if (patch[field] === null) delete next[field];
  }
  return next;
}

/** What {@link applyAgendaRecurringChange} needs beyond the series and the change. */
export interface AgendaRecurringOptions {
  /**
   * The id of the event the change splits off: the occurrence changed or
   * kept alone, or the days of the series before `changeableFrom`.
   */
  id: string;
  /** The zone of the series when its `recurrence` names none: the block's `timeZone`. */
  timeZone: string;
  /**
   * The first day (`YYYY-MM-DD`) a change of the whole series may alter. The
   * days before it are history: they split off as a series of their own,
   * under `id`, and the series keeps its id from that day on. Absent, a
   * change of the series alters every day of it.
   */
  changeableFrom?: string;
}

/** The events a change of a recurring event writes, and the ids it removes. */
export interface AgendaRecurringWrite {
  events: AgendaEvent[];
  removed: string[];
}

interface Occurrence {
  start: string;
  end?: string;
}

function isAllDay(event: Pick<AgendaEvent, "allDay" | "start">): boolean {
  return !!event.allDay || isDayKey(event.start);
}

function occurrenceOn(
  series: AgendaEvent,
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
  const start = zonedInstant(day, timeOf(series.start, zone), zone);
  if (!series.end) return { start };
  const length = minutesBetween(series.start, series.end);
  return { start, end: addMinutes(start, length, zone) };
}

function withException(series: AgendaEvent, day: string): AgendaEvent {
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
  series: AgendaEvent,
  day: string,
  id: string,
  zone: string,
): AgendaEvent {
  const { recurrence: _recurrence, end: _end, ...single } = series;
  return { ...single, ...occurrenceOn(series, day, zone), id };
}

function keepsItsDays(series: AgendaEvent): boolean {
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
  recurrence: AgendaRecurrence | undefined,
  days: number,
): AgendaRecurrence | undefined {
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
  patch: AgendaEventPatch,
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
  series: AgendaEvent,
  occurrence: Occurrence,
  patch: AgendaEventPatch,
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
  const seriesStart = zonedInstant(firstDay, timeOf(start, zone), zone);
  if (patch.end === null) return { start: seriesStart };
  const sentLength = patch.end ? minutesBetween(start, patch.end) : undefined;
  const ownLength = occurrence.end
    ? minutesBetween(occurrence.start, occurrence.end)
    : undefined;
  const length = sentLength ?? ownLength;
  return {
    start: seriesStart,
    end:
      length === undefined ? undefined : addMinutes(seriesStart, length, zone),
  };
}

function changedSeries(
  series: AgendaEvent,
  change: AgendaChange,
  day: string,
  zone: string,
): AgendaEvent {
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
  } = applyAgendaPatch(series, fields);
  return {
    ...rest,
    ...bounds,
    ...(newEnd !== undefined && { end: newEnd }),
    recurrence: shiftedRecurrence(series.recurrence, dayShift),
  };
}

interface SeriesSplit {
  /** The days before the cut, under the split-off id. Absent when the series starts on or after it. */
  history?: AgendaEvent;
  /** The days from the cut, under the series' id. Absent when the series ended before it. */
  rest?: AgendaEvent;
}

function splitSeries(
  series: AgendaEvent,
  recurrence: AgendaRecurrence,
  from: string,
  options: AgendaRecurringOptions,
  zone: string,
): SeriesSplit {
  const cut = cutSeries(dayOf(series.start, zone), recurrence, from);
  if (cut.before === 0) return { rest: series };
  const { exceptions, count } = recurrence;
  const history: AgendaEvent = {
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
  series: AgendaEvent,
  recurrence: AgendaRecurrence,
  change: AgendaChange,
  day: string,
  options: AgendaRecurringOptions,
): AgendaRecurringWrite {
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
 * @example
 * ```typescript
 * const stored = findEvent(change.id);
 * if (change.occurrence && stored.recurrence) {
 *   const { events, removed } = applyAgendaRecurringChange(stored, change, {
 *     id: newEventId(),
 *     timeZone: "Europe/Brussels",
 *   });
 *   events.forEach(writeEvent);
 *   removed.forEach(deleteEvent);
 * }
 * ```
 */
export function applyAgendaRecurringChange(
  series: AgendaEvent,
  change: AgendaChange,
  options: AgendaRecurringOptions,
): AgendaRecurringWrite {
  const { recurrence } = series;
  if (!recurrence) {
    if (change.kind === "delete") return { events: [], removed: [series.id] };
    return { events: [applyAgendaPatch(series, change.patch)], removed: [] };
  }
  const zone = recurrence.timeZone ?? options.timeZone;
  const day = change.occurrence ?? dayOf(series.start, zone);
  if (change.scope === "series") {
    return seriesWrite(series, recurrence, change, day, options);
  }
  const kept = withException(series, day);
  if (change.kind === "delete") return { events: [kept], removed: [] };
  const detached = applyAgendaPatch(
    occurrenceEvent(series, day, options.id, zone),
    change.patch,
  );
  return { events: [kept, detached], removed: [] };
}
