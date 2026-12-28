const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
const MS_PER_DAY = 86_400_000;
const DAY_KEY_LENGTH = 10;
const PAD = 2;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const FORMATS = new Map<string, Intl.DateTimeFormat>();

function formatOf(timeZone: string): Intl.DateTimeFormat {
  const known = FORMATS.get(timeZone);
  if (known) return known;
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  FORMATS.set(timeZone, format);
  return format;
}

interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function wallTime(ms: number, format: Intl.DateTimeFormat): WallTime {
  const parts: Record<string, number> = {};
  for (const part of format.formatToParts(new Date(ms))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 1,
    day: parts.day ?? 1,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
  };
}

function pad(value: number): string {
  return String(Math.abs(value)).padStart(PAD, "0");
}

function offsetMinutes(ms: number, format: Intl.DateTimeFormat): number {
  const wall = wallTime(ms, format);
  const asUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
  );
  const floored = Math.floor(ms / MS_PER_MINUTE) * MS_PER_MINUTE;
  return Math.round((asUtc - floored) / MS_PER_MINUTE);
}

function dayKeyOf(wall: Pick<WallTime, "year" | "month" | "day">): string {
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
}

function isoInstant(ms: number, timeZone: string): string {
  const format = formatOf(timeZone);
  const offset = offsetMinutes(ms, format);
  const wall = wallTime(ms, format);
  const sign = offset < 0 ? "-" : "+";
  const hours = Math.floor(Math.abs(offset) / MINUTES_PER_HOUR);
  const minutes = Math.abs(offset) % MINUTES_PER_HOUR;
  return `${dayKeyOf(wall)}T${pad(wall.hour)}:${pad(wall.minute)}:00${sign}${pad(hours)}:${pad(minutes)}`;
}

function splitDay(day: string): [number, number, number] {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return [year, month, date];
}

/**
 * Whether a text is a day of the calendar, `YYYY-MM-DD`.
 *
 * @internal
 */
export function isCalendarDay(text: string): boolean {
  if (!DAY_PATTERN.test(text)) return false;
  const [year, month, date] = splitDay(text);
  const day = new Date(Date.UTC(year, month - 1, date));
  return day.getUTCMonth() === month - 1 && day.getUTCDate() === date;
}

/**
 * Whether a day or an ISO instant exists: `new Date` turns 30 February into
 * 2 March.
 *
 * @internal
 */
export function isExistingDate(text: string): boolean {
  return (
    isCalendarDay(text.slice(0, DAY_KEY_LENGTH)) &&
    !Number.isNaN(Date.parse(text))
  );
}

/** An instant as `Date.toISOString` writes it, or with an explicit offset. */
const ISO_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Whether a text is an ISO instant that exists. One with no offset is none:
 * each server would read it in its own zone.
 *
 * @internal
 */
export function isExistingInstant(text: string): boolean {
  return ISO_INSTANT.test(text) && isExistingDate(text);
}

/**
 * The instant of a wall time (`09:30`) on a day, in a zone. A wall time the
 * clock goes through twice is its earlier instant. A wall time the clock
 * skips takes the offset before the change, which lands after the gap.
 *
 * @internal
 */
export function zonedInstant(
  day: string,
  time: string,
  timeZone: string,
): string {
  const format = formatOf(timeZone);
  const [year, month, date] = splitDay(day);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const wall = Date.UTC(year, month - 1, date, hour, minute);
  const offsets = [
    ...new Set([
      offsetMinutes(wall - MS_PER_DAY, format),
      offsetMinutes(wall + MS_PER_DAY, format),
    ]),
  ].sort((left, right) => right - left);
  for (const offset of offsets) {
    const instant = wall - offset * MS_PER_MINUTE;
    if (offsetMinutes(instant, format) === offset) {
      return isoInstant(instant, timeZone);
    }
  }
  return isoInstant(wall - Math.min(...offsets) * MS_PER_MINUTE, timeZone);
}

/**
 * Whether a start or an end is a day (`YYYY-MM-DD`), not an instant.
 *
 * @internal
 */
export function isDayKey(value: string): boolean {
  return value.length === DAY_KEY_LENGTH;
}

/**
 * The day an instant falls on in a zone. A day is its own.
 *
 * @internal
 */
export function dayOf(value: string, timeZone: string): string {
  if (isDayKey(value)) return value;
  return dayKeyOf(wallTime(Date.parse(value), formatOf(timeZone)));
}

/**
 * Minutes since midnight of an instant, in a zone.
 *
 * @internal
 */
export function minutesOfDay(value: string, timeZone: string): number {
  const wall = wallTime(Date.parse(value), formatOf(timeZone));
  return wall.hour * MINUTES_PER_HOUR + wall.minute;
}

/**
 * `HH:MM` of an instant in a zone.
 *
 * @internal
 */
export function timeOf(value: string, timeZone: string): string {
  const wall = wallTime(Date.parse(value), formatOf(timeZone));
  return `${pad(wall.hour)}:${pad(wall.minute)}`;
}

/**
 * The instant `minutes` after another one, written in a zone.
 *
 * @internal
 */
export function addMinutes(
  value: string,
  minutes: number,
  timeZone: string,
): string {
  return isoInstant(Date.parse(value) + minutes * MS_PER_MINUTE, timeZone);
}

/**
 * Minutes the wall clock of a zone shows from one instant to another: 22:00 to
 * 06:00 is 8 hours, on the night the clock changes too.
 *
 * @internal
 */
export function wallMinutesBetween(
  from: string,
  to: string,
  timeZone: string,
): number {
  return (
    daysBetween(dayOf(from, timeZone), dayOf(to, timeZone)) * MINUTES_PER_DAY +
    minutesOfDay(to, timeZone) -
    minutesOfDay(from, timeZone)
  );
}

/**
 * The instant the wall clock of a zone shows `length` minutes after `time` on
 * `day`, never before the instant of `time` itself. When a clock change leaves
 * it no later than that instant, `length` counts elapsed minutes.
 *
 * @internal
 */
export function zonedEnd(
  day: string,
  time: string,
  length: number,
  timeZone: string,
): string {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const total = hour * MINUTES_PER_HOUR + minute + length;
  const days = Math.floor(total / MINUTES_PER_DAY);
  const rest = total - days * MINUTES_PER_DAY;
  const endTime = `${pad(Math.floor(rest / MINUTES_PER_HOUR))}:${pad(rest % MINUTES_PER_HOUR)}`;
  const start = zonedInstant(day, time, timeZone);
  const end = zonedInstant(addDays(day, days), endTime, timeZone);
  return Date.parse(end) > Date.parse(start)
    ? end
    : addMinutes(start, Math.max(length, 0), timeZone);
}

/**
 * The day `count` days after another one, or before it when `count` is negative.
 *
 * @internal
 */
export function addDays(day: string, count: number): string {
  const [year, month, date] = splitDay(day);
  return new Date(Date.UTC(year, month - 1, date + count))
    .toISOString()
    .slice(0, DAY_KEY_LENGTH);
}

/**
 * Days from one day to another.
 *
 * @internal
 */
export function daysBetween(from: string, to: string): number {
  const [fromYear, fromMonth, fromDate] = splitDay(from);
  const [toYear, toMonth, toDate] = splitDay(to);
  return Math.round(
    (Date.UTC(toYear, toMonth - 1, toDate) -
      Date.UTC(fromYear, fromMonth - 1, fromDate)) /
      MS_PER_DAY,
  );
}

/**
 * The day of the week of a day: 0 Sunday to 6 Saturday.
 *
 * @internal
 */
export function weekdayOf(day: string): number {
  const [year, month, date] = splitDay(day);
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
}
