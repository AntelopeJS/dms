import type { CalendarPropsSerialized } from "../../../types/calendar.generated";
import type {
  ResolvedCalendarOptions,
  ResolvedCalendarView,
} from "./calendarModel";
import { isBoolean } from "#dms-core/app/utils/type-check";
import { isTimeZone, MINUTES_PER_DAY, parseTimeOfDay } from "./calendarTime";

/** A drag, a click on an empty slot and the details' times snap to this many minutes. */
export const CALENDAR_SNAP_MINUTES = 15;
/** A new event lasts this many minutes when it is made by a click. */
export const CALENDAR_DEFAULT_DURATION_MINUTES = 60;
/** A day of the month view draws this many chips before "+N more". */
export const CALENDAR_MAX_CHIPS_PER_DAY = 3;
/** Pixels of the day-number row at the top of a day of the month view. */
export const CALENDAR_MONTH_NUMBER_PX = 28;
/** Below this width in pixels the calendar draws the day view and folds its sidebar. */
export const CALENDAR_COMPACT_BELOW = 640;
/** Pixels an hour takes in a time grid. */
export const CALENDAR_HOUR_HEIGHT = 48;
/** The slot a time grid draws a faint line at, and a timeline by hour snaps a click to, in minutes. */
export const CALENDAR_SLOT_MINUTES = 30;
/** A time grid opens scrolled to this time of day, or to its first hour when that is later. */
const DEFAULT_SCROLL_MINUTES = 8 * 60;

/** What the reader's preferences give a calendar that does not say. */
export interface CalendarReaderDefaults {
  timeZone: string;
  weekStartsOn: number;
}

/** The object form of an option that also takes `true` or `false`, else `undefined`. */
export const optionObject = <T extends object>(
  value: T | boolean | undefined,
): T | undefined =>
  value === undefined || isBoolean(value) ? undefined : value;

const WEEK_STARTS: ReadonlyArray<0 | 1 | 6> = [0, 1, 6];

function weekStartOf(value: number | undefined): 0 | 1 | 6 {
  return WEEK_STARTS.find((start) => start === value) ?? 1;
}

/** Editing is on when the block has a `source.saveUrl`. */
export function isCalendarEditable(raw: CalendarPropsSerialized): boolean {
  return Boolean(raw.source?.saveUrl);
}

/**
 * The options with their defaults: editing only with a `source.saveUrl`, the view's
 * hours and hidden days over the block's, the zone and week start of the
 * reader when the block gives none (an unknown zone is ignored).
 */
export function resolveCalendarOptions(
  raw: CalendarPropsSerialized,
  view: ResolvedCalendarView,
  reader: CalendarReaderDefaults,
): ResolvedCalendarOptions {
  const editable = isCalendarEditable(raw);
  const create = optionObject(raw.editing?.create) ?? {};
  const zone = raw.time?.zone;
  const dayStartMinutes = parseTimeOfDay(view.dayStart, 0);
  const dayEndMinutes = Math.max(
    parseTimeOfDay(view.dayEnd, MINUTES_PER_DAY),
    dayStartMinutes,
  );
  return {
    raw,
    editable,
    canCreate: editable && raw.editing?.create !== false,
    createTrigger: create.trigger ?? "click",
    dayStartMinutes,
    dayEndMinutes,
    scrollMinutes: Math.min(
      Math.max(DEFAULT_SCROLL_MINUTES, dayStartMinutes),
      dayEndMinutes,
    ),
    weekStartsOn: weekStartOf(raw.time?.weekStartsOn ?? reader.weekStartsOn),
    hiddenDays: view.hiddenDays,
    timeZone: isTimeZone(zone) ? zone : reader.timeZone,
    fields: raw.editing?.fields ?? [],
    eventActions: raw.eventActions ?? [],
    customButtons: raw.customButtons ?? [],
  };
}
