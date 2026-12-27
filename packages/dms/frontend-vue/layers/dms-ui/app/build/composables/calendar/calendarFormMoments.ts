import { isNumber, isObject, isString } from "#dms-core/app/utils/type-check";

import type { JsonValue } from "#dms-core/app/types/json";
import {
  isDayKey,
  zonedDayKey,
  zonedEpoch,
  zonedMinutes,
} from "./calendarTime";

/** A day and a time of day of the calendar's zone, as the date picker and the time input hold them. `minutes: null`: the time is empty. */
export type CalendarMoment = { day: string; minutes: number | null };

/** The moment an instant falls on in a zone. */
export const momentOf = (epoch: number, timeZone: string): CalendarMoment => ({
  day: zonedDayKey(epoch, timeZone),
  minutes: zonedMinutes(epoch, timeZone),
});

/** The moment a form value holds; `undefined` for a value that is none. */
export function readMoment(
  value: JsonValue | undefined,
): CalendarMoment | undefined {
  if (value === null || !isObject(value) || Array.isArray(value))
    return undefined;
  const { day, minutes } = value;
  if (!isString(day)) return undefined;
  return { day, minutes: isNumber(minutes) ? minutes : null };
}

/** The instant of a moment in a zone; `null` while its day or its time is empty. */
export function momentEpoch(
  moment: CalendarMoment | undefined,
  timeZone: string,
): number | null {
  if (!moment || !isDayKey(moment.day) || moment.minutes === null) return null;
  return zonedEpoch(moment.day, moment.minutes, timeZone);
}

const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const WALL_CLOCK = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/;
const MINUTES_PER_HOUR = 60;

export function momentOfStored(
  value: JsonValue | undefined,
  timeZone: string,
): CalendarMoment | undefined {
  if (!isString(value) || !value) return undefined;
  if (HAS_OFFSET.test(value)) {
    const epoch = Date.parse(value);
    return Number.isNaN(epoch) ? undefined : momentOf(epoch, timeZone);
  }
  const clock = WALL_CLOCK.exec(value);
  if (clock) {
    const [, day = "", hours = "0", minutes = "0"] = clock;
    return {
      day,
      minutes: Number(hours) * MINUTES_PER_HOUR + Number(minutes),
    };
  }
  return isDayKey(value) ? { day: value, minutes: null } : undefined;
}

/** The instant of a stored date-time, read in the zone when it holds no offset; `null` when it is none. */
export function storedEpoch(value: string, timeZone: string): number | null {
  if (!HAS_OFFSET.test(value))
    return momentEpoch(momentOfStored(value, timeZone), timeZone);
  const epoch = Date.parse(value);
  return Number.isNaN(epoch) ? null : epoch;
}
