import type {
  CalendarCategory,
  CalendarDetailsContainer,
  CalendarEvent,
  CalendarRecurrence,
  CalendarResource,
} from "../../../types/calendar.generated";
import type { CalendarDayKey, CalendarOccurrence } from "./calendarModel";
import type { CalendarEditMark } from "./calendarChanges";
import { calendarPaint } from "./calendarPaint";
import { expandRecurrence, occurrenceKey } from "./calendarRecurrence";
import {
  addDays,
  dayStartEpoch,
  daysBetween,
  isDayKey,
  isTimeZone,
  MINUTE_MS,
  MINUTES_PER_DAY,
  parseDay,
  parseInstant,
  zonedDayKey,
  zonedEpoch,
  zonedMinutes,
} from "./calendarTime";

/** What normalizing the events of a range needs. */
export interface CalendarNormalizeSettings {
  timeZone: string;
  /** The range shown: its first and last day, and their bounds. */
  from: CalendarDayKey;
  to: CalendarDayKey;
  start: number;
  end: number;
  /** The days drawn; an occurrence on none of them (a hidden day) is left out. */
  shownDays?: ReadonlySet<CalendarDayKey>;
  defaultDurationMinutes: number;
  /** The block allows editing (a `saveUrl`). */
  editable: boolean;
  detailsContainer: CalendarDetailsContainer;
  categories: ReadonlyMap<string, CalendarCategory>;
  /** The resources by id: an event planned on one that is not `editable` is read-only. */
  resources: ReadonlyMap<string, CalendarResource>;
  /** How the events with a change not written show it. */
  marks?: ReadonlyMap<string, CalendarEditMark>;
}

interface EventBounds {
  allDay: boolean;
  start: number;
  end: number;
  startDay: CalendarDayKey;
  endDay: CalendarDayKey;
}

/** An event's bounds read from its fields: `null` when its start is not a date. */
export function eventBounds(
  event: CalendarEvent,
  timeZone: string,
  defaultDurationMinutes: number,
): EventBounds | null {
  const allDay = event.allDay ?? isDayKey(event.start);
  if (allDay) {
    const startDay = parseDay(event.start, timeZone);
    if (!startDay) return null;
    const ending = parseDay(event.end, timeZone) ?? startDay;
    const endDay = ending < startDay ? startDay : ending;
    return {
      allDay,
      startDay,
      endDay,
      start: dayStartEpoch(startDay, timeZone),
      end: dayStartEpoch(addDays(endDay, 1), timeZone),
    };
  }
  const start = parseInstant(event.start, timeZone);
  if (start === null) return null;
  const read = parseInstant(event.end, timeZone);
  const end =
    read !== null && read >= start
      ? read
      : start + defaultDurationMinutes * MINUTE_MS;
  return { allDay, start, end, ...timedDays(start, end, timeZone) };
}

function timedDays(start: number, end: number, timeZone: string) {
  const startDay = zonedDayKey(start, timeZone);
  const endDay = end > start ? zonedDayKey(end - 1, timeZone) : startDay;
  return { startDay, endDay };
}

function occurrenceBounds(
  bounds: EventBounds,
  day: CalendarDayKey,
  zones: SeriesZones,
): EventBounds {
  const spanDays = daysBetween(bounds.startDay, bounds.endDay);
  if (bounds.allDay) {
    const endDay = addDays(day, spanDays);
    return {
      allDay: true,
      startDay: day,
      endDay,
      start: dayStartEpoch(day, zones.calendar),
      end: dayStartEpoch(addDays(endDay, 1), zones.calendar),
    };
  }
  const { series } = zones;
  const endOffset = daysBetween(
    bounds.startDay,
    zonedDayKey(bounds.end, series),
  );
  const start = zonedEpoch(day, zonedMinutes(bounds.start, series), series);
  const end = Math.max(
    start,
    zonedEpoch(
      addDays(day, endOffset),
      zonedMinutes(bounds.end, series),
      series,
    ),
  );
  return {
    allDay: false,
    start,
    end,
    ...timedDays(start, end, zones.calendar),
  };
}

interface SeriesZones {
  series: string;
  calendar: string;
}

function seriesOccurrences(
  event: CalendarEvent,
  recurrence: CalendarRecurrence,
  settings: CalendarNormalizeSettings,
  kept: (bounds: EventBounds) => boolean,
): CalendarOccurrence[] {
  const zones: SeriesZones = {
    series: isTimeZone(recurrence.timeZone)
      ? recurrence.timeZone
      : settings.timeZone,
    calendar: settings.timeZone,
  };
  const bounds = eventBounds(
    event,
    zones.series,
    settings.defaultDurationMinutes,
  );
  if (!bounds) return [];
  const window = bounds.allDay
    ? { from: settings.from, to: settings.to }
    : {
        from: zonedDayKey(settings.start, zones.series),
        to: zonedDayKey(
          Math.max(settings.end - 1, settings.start),
          zones.series,
        ),
      };
  const days = expandRecurrence(bounds.startDay, recurrence, {
    ...window,
    spanDays: daysBetween(bounds.startDay, bounds.endDay),
  });
  return days
    .map((day) => ({ day, bounds: occurrenceBounds(bounds, day, zones) }))
    .filter((entry) => kept(entry.bounds))
    .map((entry) => toOccurrence(event, entry.bounds, settings, entry.day));
}

function overlapsRange(
  bounds: EventBounds,
  settings: CalendarNormalizeSettings,
) {
  if (bounds.end === bounds.start)
    return bounds.start >= settings.start && bounds.start < settings.end;
  return bounds.start < settings.end && bounds.end > settings.start;
}

function touchesShownDay(
  bounds: EventBounds,
  shownDays: ReadonlySet<CalendarDayKey> | undefined,
): boolean {
  if (!shownDays) return true;
  for (let day = bounds.startDay; day <= bounds.endDay; day = addDays(day, 1)) {
    if (shownDays.has(day)) return true;
  }
  return false;
}

function permissionsOf(
  event: CalendarEvent,
  category: CalendarCategory | undefined,
  settings: CalendarNormalizeSettings,
) {
  const editable =
    settings.editable &&
    category?.editable !== false &&
    (event.resourceIds ?? []).every(
      (id) => settings.resources.get(id)?.editable !== false,
    ) &&
    event.editable !== false;
  return {
    canEdit: editable,
    canMove: editable && event.startEditable !== false,
    canResize: editable && event.durationEditable !== false,
    canDelete: editable && event.deletable !== false,
  };
}

function markOf(
  event: CalendarEvent,
  key: string,
  marks: ReadonlyMap<string, CalendarEditMark> | undefined,
): Partial<CalendarOccurrence> {
  const mark = marks?.get(key) ?? marks?.get(event.id);
  return mark ? { state: mark.state } : {};
}

function toOccurrence(
  event: CalendarEvent,
  bounds: EventBounds,
  settings: CalendarNormalizeSettings,
  seriesDay?: CalendarDayKey,
): CalendarOccurrence {
  const { timeZone } = settings;
  const category = event.categoryId
    ? settings.categories.get(event.categoryId)
    : undefined;
  const key = seriesDay ? occurrenceKey(event.id, seriesDay) : event.id;
  const endsAtMidnight =
    !bounds.allDay && zonedDayKey(bounds.end, timeZone) !== bounds.endDay;
  return {
    key,
    event,
    allDay: bounds.allDay,
    start: bounds.start,
    end: bounds.end,
    startDay: bounds.startDay,
    endDay: bounds.endDay,
    startMinutes: bounds.allDay ? 0 : zonedMinutes(bounds.start, timeZone),
    endMinutes:
      bounds.allDay || endsAtMidnight
        ? MINUTES_PER_DAY
        : zonedMinutes(bounds.end, timeZone),
    category,
    resourceIds: event.resourceIds ?? [],
    paint: calendarPaint(event.color ?? category?.color),
    ...permissionsOf(event, category, settings),
    details: settings.detailsContainer,
    ...(seriesDay && {
      recurring: { seriesId: event.id, occurrence: seriesDay },
    }),
    ...markOf(event, key, settings.marks),
  };
}

/** The occurrences of one event within the range. */
export function eventOccurrences(
  event: CalendarEvent,
  settings: CalendarNormalizeSettings,
): CalendarOccurrence[] {
  const kept = (entry: EventBounds) =>
    overlapsRange(entry, settings) &&
    touchesShownDay(entry, settings.shownDays);
  if (event.recurrence)
    return seriesOccurrences(event, event.recurrence, settings, kept);
  const bounds = eventBounds(
    event,
    settings.timeZone,
    settings.defaultDurationMinutes,
  );
  if (!bounds) return [];
  return kept(bounds) ? [toOccurrence(event, bounds, settings)] : [];
}

/** Earlier first; at one start, the longer first (it takes the first column). */
export function compareOccurrences(
  a: CalendarOccurrence,
  b: CalendarOccurrence,
): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  return (
    a.start - b.start ||
    b.end - b.start - (a.end - a.start) ||
    (a.event.title ?? "").localeCompare(b.event.title ?? "")
  );
}

/** Every occurrence of the events within the range, in drawing order. */
export function buildOccurrences(
  events: CalendarEvent[],
  settings: CalendarNormalizeSettings,
): CalendarOccurrence[] {
  return events
    .flatMap((event) => eventOccurrences(event, settings))
    .sort(compareOccurrences);
}
