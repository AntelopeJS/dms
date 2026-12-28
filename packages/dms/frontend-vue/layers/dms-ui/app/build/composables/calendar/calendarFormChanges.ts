import { isString } from "#dms-core/app/utils/type-check";

import type { Data } from "../../components/table/Table.types";
import type {
  CalendarChange,
  CalendarEventActionSerialized,
  CalendarEventData,
  CalendarEventPatch,
  CalendarRecurringScope,
} from "../../../types/calendar.generated";
import type { CalendarDetailsState, CalendarOccurrence } from "./calendarModel";
import { meetsFieldCondition } from "../form/fieldCondition.generated";
import { calendarNewId } from "./calendarApply";
import { storedEpoch } from "./calendarFormMoments";
import {
  zonedDayKey,
  zonedEpoch,
  zonedIso,
  zonedMinutes,
} from "./calendarTime";
import {
  copyField,
  dataValue,
  PATCH_FIELDS,
  type CalendarPatchValue,
} from "./calendarPatchFields";

const minuteIso = (epoch: number, timeZone: string): string =>
  zonedIso(
    zonedEpoch(
      zonedDayKey(epoch, timeZone),
      zonedMinutes(epoch, timeZone),
      timeZone,
    ),
    timeZone,
  );

/**
 * The fields of an occurrence as a patch: what a change compares with and
 * sends as `previous`. `instantIso` writes its start and its end.
 */
function occurrencePatch(
  occurrence: CalendarOccurrence,
  timeZone: string,
  instantIso = zonedIso,
): CalendarEventPatch {
  const { event } = occurrence;
  return {
    title: event.title,
    categoryId: event.categoryId,
    resourceIds: event.resourceIds,
    location: event.location,
    description: event.description,
    data: event.data,
    allDay: occurrence.allDay,
    start: occurrence.allDay
      ? occurrence.startDay
      : instantIso(occurrence.start, timeZone),
    end: occurrence.allDay
      ? occurrence.endDay
      : instantIso(occurrence.end, timeZone),
  };
}

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

const isDateTime = (value: CalendarPatchValue): value is string =>
  isString(value) && ISO_DATE_TIME.test(value);

function sameValue(
  a: CalendarPatchValue,
  b: CalendarPatchValue,
  timeZone: string,
): boolean {
  if (isDateTime(a) && isDateTime(b)) {
    const left = storedEpoch(a, timeZone);
    const right = storedEpoch(b, timeZone);
    if (left !== null && right !== null) return left === right;
  }
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

const isBlank = (value: CalendarPatchValue) =>
  value === undefined || value === null;

const isNoResources = (value: CalendarPatchValue) =>
  isBlank(value) || (Array.isArray(value) && value.length === 0);

function diffData(
  next: CalendarEventData,
  before: CalendarEventData | undefined = {},
  timeZone: string,
): { data: CalendarEventData; previous: CalendarEventData } | null {
  const changed = Object.keys(next).filter((key) => {
    const value = dataValue(next, key);
    const was = dataValue(before, key);
    if (isBlank(value) && isBlank(was)) return false;
    return !sameValue(value, was, timeZone);
  });
  if (changed.length === 0) return null;
  const previous: CalendarEventData = { ...before };
  for (const key of changed) previous[key] = dataValue(before, key) ?? null;
  return { data: { ...before, ...next }, previous };
}

const MOMENTS = ["start", "end"] as const;

/** A patch and the fields it changes, as they were. */
export interface CalendarPatchDiff {
  patch: CalendarEventPatch;
  previous: CalendarEventPatch;
}

/**
 * The keys of `next` that differ from `before`, and what they were: a
 * field `next` clears is sent as `null`, and one `before` lacked comes back
 * as `null` in `previous` (Undo clears it). A change of the start or the end
 * sends both, so the route stores the times the form showed instead of
 * inferring one.
 */
function diffPatch(
  next: CalendarEventPatch,
  before: CalendarEventPatch,
  timeZone: string,
): CalendarPatchDiff {
  const patch: CalendarEventPatch = {};
  const previous: CalendarEventPatch = {};
  for (const key of PATCH_FIELDS) {
    if (!Object.hasOwn(next, key)) continue;
    const value = next[key];
    const was = before[key];
    const isResources = key === "resourceIds";
    const isUnset = isResources ? isNoResources : isBlank;
    if (isUnset(value) && isUnset(was)) continue;
    if (sameValue(value, was, timeZone)) continue;
    copyField(patch, next, key);
    copyField(previous, before, key);
    if (isResources) previous.resourceIds ??= [];
  }
  if (MOMENTS.some((key) => Object.hasOwn(patch, key)))
    for (const key of MOMENTS)
      if (!Object.hasOwn(patch, key) && !isBlank(next[key])) {
        copyField(patch, next, key);
        copyField(previous, before, key);
      }
  const data = next.data ? diffData(next.data, before.data, timeZone) : null;
  if (data) {
    patch.data = data.data;
    previous.data = data.previous;
  }
  return { patch, previous };
}

function withoutNulls(patch: CalendarEventPatch): CalendarEventPatch {
  const result: CalendarEventPatch = {};
  for (const key of PATCH_FIELDS)
    if (patch[key] !== null && patch[key] !== undefined)
      copyField(result, patch, key);
  if (patch.data)
    result.data = Object.fromEntries(
      Object.entries(patch.data).filter(([, value]) => value !== null),
    );
  return result;
}

/**
 * The change with the occurrence's own instants where it holds the wall clock
 * the form shows them at: the form cannot tell the two 02:30 of a fall-back
 * day apart. An end typed in the hour that repeats follows the start: it is
 * the second one when the start is.
 */
function withOwnInstants(
  { patch, previous }: CalendarPatchDiff,
  occurrence: CalendarOccurrence,
  timeZone: string,
): CalendarPatchDiff {
  if (occurrence.allDay) return { patch, previous };
  const own: CalendarPatchDiff = {
    patch: { ...patch },
    previous: { ...previous },
  };
  for (const key of MOMENTS) {
    const shown = minuteIso(occurrence[key], timeZone);
    const instant = zonedIso(occurrence[key], timeZone);
    if (patch[key] === shown) own.patch[key] = instant;
    if (previous[key] === shown) own.previous[key] = instant;
  }
  const { start, end } = own.patch;
  if (!start || !end || !patch.start) return own;
  const later = Date.parse(start) - Date.parse(patch.start);
  if (later > 0 && Date.parse(end) <= Date.parse(start))
    own.patch.end = zonedIso(Date.parse(end) + later, timeZone);
  return own;
}

/** The change that creates an event from the form. */
export function createChange(patch: CalendarEventPatch): CalendarChange {
  return {
    kind: "create",
    tempId: calendarNewId(),
    patch: withoutNulls(patch),
  };
}

/**
 * The change that saves the form over an occurrence, `null` when nothing
 * changed. On an occurrence of a recurring event it names the series, the
 * occurrence's day and the scope picked.
 */
export function updateChange(
  occurrence: CalendarOccurrence,
  next: CalendarEventPatch,
  timeZone: string,
  scope?: CalendarRecurringScope,
): CalendarChange | null {
  const { patch, previous } = withOwnInstants(
    diffPatch(next, occurrencePatch(occurrence, timeZone, minuteIso), timeZone),
    occurrence,
    timeZone,
  );
  if (Object.keys(patch).length === 0) return null;
  return {
    kind: "update",
    id: occurrence.recurring?.seriesId ?? occurrence.event.id,
    patch,
    previous,
    ...(occurrence.recurring && {
      occurrence: occurrence.recurring.occurrence,
      scope: scope ?? "occurrence",
    }),
  };
}

/**
 * Whether the details show the form of the event a change edits: the form of
 * a new event for a `create`, else the form of the occurrence the change names
 * (its series and day when it is one of a recurring event).
 */
export function isFormOf(
  details: CalendarDetailsState | null,
  change: CalendarChange,
): boolean {
  if (details?.mode !== "edit") return false;
  const { occurrence } = details;
  if (!occurrence) return change.kind === "create";
  return (
    change.id === (occurrence.recurring?.seriesId ?? occurrence.event.id) &&
    change.occurrence === occurrence.recurring?.occurrence
  );
}

/** The change that deletes an occurrence (or its series). */
export function deleteChange(
  occurrence: CalendarOccurrence,
  timeZone: string,
  scope?: CalendarRecurringScope,
): CalendarChange {
  return {
    kind: "delete",
    id: occurrence.recurring?.seriesId ?? occurrence.event.id,
    previous: occurrencePatch(occurrence, timeZone),
    ...(occurrence.recurring && {
      occurrence: occurrence.recurring.occurrence,
      scope: scope ?? "occurrence",
    }),
  };
}

/**
 * What `{{row.X}}` reads on an occurrence: its `data`, then the event's own
 * fields (`id`, `title`, `start`, `end` of this occurrence, `allDay`,
 * `categoryId`, `location`) and `occurrence` on a recurring one.
 */
export function calendarActionRow(
  occurrence: CalendarOccurrence,
  timeZone: string,
): Data {
  const { event } = occurrence;
  const moments = occurrencePatch(occurrence, timeZone);
  return {
    ...event.data,
    id: occurrence.recurring?.seriesId ?? event.id,
    title: event.title,
    start: moments.start,
    end: moments.end,
    allDay: occurrence.allDay,
    categoryId: event.categoryId ?? occurrence.category?.id,
    location: event.location,
    ...(occurrence.recurring && {
      occurrence: occurrence.recurring.occurrence,
    }),
  };
}

export const isActionOffered = (
  { visibleWhen }: Pick<CalendarEventActionSerialized, "visibleWhen">,
  row: Data,
): boolean => !visibleWhen || meetsFieldCondition(visibleWhen, row);

/** The letters, lower-cased, that event actions set as their `shortcut`. */
export function shortcutLetters(
  actions: readonly CalendarEventActionSerialized[],
): string[] {
  return [
    ...new Set(
      actions.flatMap((action) => action.shortcut?.toLowerCase() ?? []),
    ),
  ];
}

/**
 * The event action that Shift and `letter` run on the event of `row`: the
 * first one whose `shortcut` is that letter, in either case, and that is
 * offered on the row.
 */
export function shortcutAction(
  actions: readonly CalendarEventActionSerialized[],
  letter: string,
  row: Data,
): CalendarEventActionSerialized | undefined {
  return actions.find(
    (action) =>
      action.shortcut?.toLowerCase() === letter.toLowerCase() &&
      isActionOffered(action, row),
  );
}
