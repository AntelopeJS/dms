import { isKnownTimeZone } from "#dms-core/app/utils/regional";
import type {
  CalendarChange,
  CalendarEvent,
  CalendarEventPatch,
  CalendarRecurrence,
} from "../../../types/calendar.generated";
import { mergePatch, patchEvent, withoutAbsent } from "./calendarPatch";
import {
  addDays,
  DAYS_PER_WEEK,
  daysBetween,
  isDayKey,
  MINUTES_PER_DAY,
  zonedDayKey,
  zonedEpoch,
  zonedIso,
  zonedMinutes,
} from "./calendarTime";

/** How far an occurrence moved, in the series' zone: whole days, and wall-clock minutes. */
export interface CalendarZonedShift {
  days: number;
  minutes: number;
}

function dayOf(value: string, timeZone: string): string | null {
  if (isDayKey(value)) return value;
  const epoch = Date.parse(value);
  return Number.isNaN(epoch) ? null : zonedDayKey(epoch, timeZone);
}

function wallOf(value: string, timeZone: string): number | null {
  if (isDayKey(value)) return null;
  const epoch = Date.parse(value);
  return Number.isNaN(epoch) ? null : zonedMinutes(epoch, timeZone);
}

/** The days and wall-clock minutes from `before` to `after`; `null` when either is not a date. */
export function zonedShift(
  before: string | null | undefined,
  after: string | null | undefined,
  timeZone: string,
): CalendarZonedShift | null {
  if (!before || !after) return null;
  const from = dayOf(before, timeZone);
  const to = dayOf(after, timeZone);
  if (!from || !to) return null;
  const minutes =
    (wallOf(after, timeZone) ?? 0) - (wallOf(before, timeZone) ?? 0);
  return { days: daysBetween(from, to), minutes };
}

/** A bound moved by a zoned shift: its day by the days, its wall clock by the minutes (DST-safe). */
export function shiftBound(
  bound: string | undefined,
  shift: CalendarZonedShift | null,
  timeZone: string,
): string | undefined {
  if (!bound || !shift) return bound;
  if (isDayKey(bound)) return addDays(bound, shift.days);
  const epoch = Date.parse(bound);
  if (Number.isNaN(epoch)) return bound;
  const day = addDays(zonedDayKey(epoch, timeZone), shift.days);
  const minutes = zonedMinutes(epoch, timeZone) + shift.minutes;
  return zonedIso(zonedEpoch(day, minutes, timeZone), timeZone);
}

/** How long an event is on the wall clock of its zone: whole days, or minutes. */
interface CalendarLength {
  days?: number;
  minutes?: number;
}

function lengthOf(
  start: string | null | undefined,
  end: string | null | undefined,
  timeZone: string,
): CalendarLength | null {
  if (!start || !end) return null;
  const shift = zonedShift(start, end, timeZone);
  if (!shift) return null;
  if (isDayKey(start) || isDayKey(end)) return { days: shift.days };
  return { minutes: shift.days * MINUTES_PER_DAY + shift.minutes };
}

function addLength(
  start: string,
  length: CalendarLength,
  timeZone: string,
): string | undefined {
  if (isDayKey(start)) return addDays(start, length.days ?? 0);
  const day = dayOf(start, timeZone);
  const wall = wallOf(start, timeZone);
  if (length.minutes === undefined || !day || wall === null) return undefined;
  const end = zonedEpoch(day, wall + length.minutes, timeZone);
  return zonedIso(Math.max(end, Date.parse(start)), timeZone);
}

/** The zone a series keeps its wall clock and its days in: its own, else the calendar's. */
export function seriesTimeZone(event: CalendarEvent, timeZone: string): string {
  const own = event.recurrence?.timeZone;
  return own && isKnownTimeZone(own) ? own : timeZone;
}

const keepsItsDays = (event: CalendarEvent) =>
  event.recurrence?.frequency === "weekly" &&
  (event.recurrence.weekdays?.length ?? 0) > 1;

function shiftRecurrence(
  recurrence: CalendarRecurrence | undefined,
  days: number,
): CalendarRecurrence | undefined {
  if (!recurrence || !days) return recurrence;
  const turn = ((days % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK;
  return {
    ...recurrence,
    ...(recurrence.weekdays?.length && {
      weekdays: recurrence.weekdays.map(
        (weekday) => (weekday + turn) % DAYS_PER_WEEK,
      ),
    }),
    ...(recurrence.exceptions && {
      exceptions: recurrence.exceptions.map((day) => addDays(day, days)),
    }),
    ...(recurrence.until && { until: addDays(recurrence.until, days) }),
  };
}

interface SeriesMove {
  zone: string;
  days: number;
  allDay: boolean;
  before?: string;
  after?: string;
}

function seriesStart(event: CalendarEvent, move: SeriesMove): string {
  const { zone } = move;
  const day = dayOf(event.start, zone);
  if (!day) return event.start;
  const movedDay = addDays(day, move.days);
  if (move.allDay) return movedDay;
  const own = wallOf(event.start, zone);
  const after = move.after ? wallOf(move.after, zone) : null;
  const before = move.before ? wallOf(move.before, zone) : null;
  const minutes =
    own !== null && after !== null && before !== null
      ? own + after - before
      : (after ?? own ?? 0);
  return zonedIso(zonedEpoch(movedDay, minutes, zone), zone);
}

function seriesEnd(
  event: CalendarEvent,
  start: string,
  change: CalendarChange,
  zone: string,
): string | undefined {
  const patch = change.patch ?? {};
  const previous = change.previous ?? {};
  if (patch.end === null) return undefined;
  if (patch.end === undefined && !event.end) return undefined;
  const length =
    (patch.end !== undefined
      ? lengthOf(patch.start ?? previous.start, patch.end, zone)
      : lengthOf(previous.start, previous.end, zone)) ??
    lengthOf(event.start, event.end, zone);
  return length ? addLength(start, length, zone) : event.end;
}

/**
 * A series changed through one of its occurrences: the change's `start`
 * and `end` are the occurrence's, `previous` holds them as they were.
 */
export function patchSeries(
  event: CalendarEvent,
  change: CalendarChange,
  timeZone: string,
): CalendarEvent {
  const { start, end: _end, allDay, ...rest } = change.patch ?? {};
  const zone = seriesTimeZone(event, timeZone);
  const previous = {
    ...occurrenceOf(event, change.occurrence, zone),
    ...withoutAbsent(change.previous),
  };
  const asRead: CalendarChange = { ...change, previous };
  const before = previous.start ?? undefined;
  const after = start ?? before;
  const shift = zonedShift(before, after, zone);
  const move: SeriesMove = {
    zone,
    days: keepsItsDays(event) ? 0 : (shift?.days ?? 0),
    allDay: allDay ?? event.allDay ?? isDayKey(event.start),
    before,
    after,
  };
  const newStart = seriesStart(event, move);
  const { end: _oldEnd, ...kept } = event;
  const newEnd = seriesEnd(event, newStart, asRead, zone);
  const moved: CalendarEvent = {
    ...kept,
    start: newStart,
    ...(newEnd !== undefined && { end: newEnd }),
    ...(allDay !== undefined && { allDay }),
    recurrence: shiftRecurrence(event.recurrence, move.days),
  };
  return patchEvent(moved, rest);
}

function occurrenceOf(
  event: CalendarEvent,
  occurrence: string | undefined,
  zone: string,
): CalendarEventPatch {
  const first = dayOf(event.start, zone);
  if (!occurrence || !first) return {};
  const shift: CalendarZonedShift = {
    days: daysBetween(first, occurrence),
    minutes: 0,
  };
  return {
    start: shiftBound(event.start, shift, zone),
    ...(event.end && { end: shiftBound(event.end, shift, zone) }),
  };
}

/** Whether two changes edit one series, each through an occurrence. */
export function isSeriesPair(
  existing: CalendarChange,
  next: CalendarChange,
): boolean {
  return (
    existing.scope === "series" &&
    next.scope === "series" &&
    Boolean(existing.occurrence && next.occurrence)
  );
}

function rebasedStart(
  base: string | undefined,
  next: string | undefined,
  shift: CalendarZonedShift | null,
  timeZone: string,
): string | undefined {
  const day = base && dayOf(base, timeZone);
  if (!day || !next || !shift || isDayKey(base) === isDayKey(next))
    return shiftBound(base, shift, timeZone);
  const movedDay = addDays(day, shift.days);
  if (isDayKey(next)) return movedDay;
  const minutes = wallOf(next, timeZone) ?? 0;
  return zonedIso(zonedEpoch(movedDay, minutes, timeZone), timeZone);
}

/**
 * Two series changes made through occurrences as one, written through the
 * first: the second is made on the series as the first draws it, so its move
 * (zoned days and wall time) and new length are laid onto the first's patch,
 * and the series moves by both. One that turns the series all-day or timed
 * gives it its own kind of times.
 */
export function rebaseSeriesChange(
  existing: CalendarChange,
  next: CalendarChange,
  timeZone: string,
): CalendarChange {
  const first = existing.patch ?? {};
  const second = next.patch ?? {};
  if (second.start === undefined && second.end === undefined)
    return { ...existing, patch: mergePatch(first, second) };
  const shift = zonedShift(next.previous?.start, second.start, timeZone);
  const base = first.start ?? existing.previous?.start ?? undefined;
  const start = rebasedStart(base, second.start, shift, timeZone);
  const { start: _start, end: secondEnd, ...secondRest } = second;
  const patch: CalendarEventPatch = { ...mergePatch(first, secondRest), start };
  if (secondEnd === null) patch.end = null;
  else if (secondEnd !== undefined && start) {
    const length = lengthOf(
      second.start ?? next.previous?.start,
      secondEnd,
      timeZone,
    );
    patch.end = length ? addLength(start, length, timeZone) : secondEnd;
  } else
    patch.end =
      shiftBound(first.end ?? undefined, shift, timeZone) ?? first.end;
  return { ...existing, patch };
}
