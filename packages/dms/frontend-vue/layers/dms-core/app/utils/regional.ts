import { isString } from "./type-check";

/** `h23`: 24-hour clock (14:05); `h12`: 12-hour clock (2:05 PM). */
export type TimeFormatPreference = "h23" | "h12";

/** `numeric`: 01/10/2026; `text`: the month as a word (1 Oct 2026). */
export type DateFormatPreference = "numeric" | "text";

/** First day of the week: 0 Sunday, 1 Monday, 6 Saturday. */
export type WeekStartPreference = 0 | 1 | 6;

/**
 * How the signed-in user wants dates and times written. An unset field is
 * automatic: the browser's time zone, the language's week and clock, and each
 * screen's own date format.
 */
export interface RegionalPreferences {
  timeZone?: string;
  weekStart?: WeekStartPreference;
  timeFormat?: TimeFormatPreference;
  dateFormat?: DateFormatPreference;
}

/** The regional fields as the session user carries them. */
export interface RegionalPreferenceFields {
  timeZone?: unknown;
  weekStart?: unknown;
  timeFormat?: unknown;
  dateFormat?: unknown;
}

export interface RegionalOptionsSettings {
  /**
   * Keep the browser's time zone. For values that are calendar days computed
   * in the browser (a date picker's day, a period's bounds): moving them to
   * another zone would show the day before or after.
   */
  keepLocalZone?: boolean;
}

type PreferencesSource = () => RegionalPreferences;
type ReaderTimeZoneSource = () => string | null | undefined;

const WEEK_STARTS: readonly WeekStartPreference[] = [0, 1, 6];
const TIME_FORMATS: readonly TimeFormatPreference[] = ["h23", "h12"];
const DATE_FORMATS: readonly DateFormatPreference[] = ["numeric", "text"];
const TEXT_MONTHS: readonly string[] = ["long", "short", "narrow"];
const NUMERIC_MONTHS: readonly string[] = ["numeric", "2-digit"];
const DAY_MS = 24 * 60 * 60 * 1000;
const MONDAY = 1;
const DAYS_PER_WEEK = 7;

/**
 * The region each language the DMS is translated into is written for: its
 * texts are British English and French of France (`core-en-GB.json`,
 * `core-fr-FR.json`), while the interface language is the bare tag.
 */
const DMS_TEXT_LOCALES: Record<
  Parameters<typeof regionalFormatLocale>[0],
  ReturnType<typeof regionalFormatLocale>
> = {
  en: "en-GB",
  fr: "fr-FR",
};

/** `timeStyle` as the fields it stands for, when a date format replaces `dateStyle`. */
const TIME_STYLE_FIELDS = {
  full: { hour: "2-digit", minute: "2-digit", second: "2-digit" },
  long: { hour: "2-digit", minute: "2-digit", second: "2-digit" },
  medium: { hour: "2-digit", minute: "2-digit", second: "2-digit" },
  short: { hour: "2-digit", minute: "2-digit" },
} satisfies Record<
  NonNullable<Intl.DateTimeFormatOptions["timeStyle"]>,
  Intl.DateTimeFormatOptions
>;

const NUMERIC_DATE: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
};

const MAX_KEPT = 500;
const MID_WINTER = new Date(Date.UTC(2026, 0));
const MID_SUMMER = new Date(Date.UTC(2026, 6));

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>();
const knownTimeZones = new Map<string, boolean>();
let preferencesSource: PreferencesSource | undefined;
let readerTimeZoneSource: ReaderTimeZoneSource | undefined;

const runtimeZoneOffsets = (): number[] => [
  MID_WINTER.getTimezoneOffset(),
  MID_SUMMER.getTimezoneOffset(),
];

/**
 * What `cache` keeps under `key`, or what `read` gives, then kept. A cache
 * that is full starts over: a server keeps one for every visitor, and part of
 * its keys, a time zone for one, comes from the browser.
 *
 * @internal
 */
export function remembered<Value extends NonNullable<unknown>>(
  cache: Map<string, Value>,
  key: string,
  read: () => Value,
): Value {
  const kept = cache.get(key);
  if (kept !== undefined) return kept;
  const value = read();
  if (cache.size >= MAX_KEPT) cache.clear();
  cache.set(key, value);
  return value;
}

function dateTimeFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = JSON.stringify([
    locale,
    options,
    options.timeZone ?? runtimeZoneOffsets(),
  ]);
  return remembered(
    dateTimeFormats,
    key,
    () => new Intl.DateTimeFormat(locale, options),
  );
}

/** Whether the runtime knows `timeZone` (an unknown one would throw in Intl). */
export function isKnownTimeZone(timeZone: string): boolean {
  return remembered(knownTimeZones, timeZone, () => {
    try {
      new Intl.DateTimeFormat("en", { timeZone });
      return true;
    } catch {
      return false;
    }
  });
}

/** The time zone the browser (or the server, while rendering) runs in. */
export function browserTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

const pickFrom = <T>(
  allowed: readonly T[],
  value: RegionalPreferenceFields[keyof RegionalPreferenceFields],
) => allowed.find((candidate) => candidate === value);

/**
 * Keeps the regional preferences of a session user that this runtime can
 * apply, so a stale or hand-edited value never makes a date throw.
 */
export function readRegionalPreferences(
  fields: RegionalPreferenceFields | null | undefined,
): RegionalPreferences {
  if (!fields) return {};
  const timeZone =
    isString(fields.timeZone) && isKnownTimeZone(fields.timeZone)
      ? fields.timeZone
      : undefined;
  return {
    timeZone,
    weekStart: pickFrom<WeekStartPreference>(WEEK_STARTS, fields.weekStart),
    timeFormat: pickFrom<TimeFormatPreference>(TIME_FORMATS, fields.timeFormat),
    dateFormat: pickFrom<DateFormatPreference>(DATE_FORMATS, fields.dateFormat),
  };
}

/**
 * Tells the shared formatters where to read the current user's preferences.
 * The source is called on every format, so on the server it resolves the
 * request being rendered rather than a value captured once.
 */
export function setRegionalPreferencesSource(source: PreferencesSource): void {
  preferencesSource = source;
}

/**
 * Tells a server render where to read the zone of the browser it renders for
 * (its `dms-time-zone` cookie). Called on every read, so it resolves the
 * request being rendered rather than a value captured once.
 */
export function setReaderTimeZoneSource(source: ReaderTimeZoneSource): void {
  readerTimeZoneSource = source;
}

/**
 * The time zone of the browser the page is for, when it is not the zone the
 * code runs in: `undefined` in the browser, where it is; on a server, the zone
 * the browser's cookie names, if this runtime knows it. Dates computed or
 * written for the browser use it, so the server renders what the browser
 * renders.
 */
export function readerTimeZone(): string | undefined {
  if (typeof window !== "undefined") return undefined;
  let zone: string | null | undefined;
  try {
    zone = readerTimeZoneSource?.();
  } catch {
    return undefined;
  }
  const ownZone = dateTimeFormat("en", {}).resolvedOptions().timeZone;
  return zone && zone !== ownZone && isKnownTimeZone(zone) ? zone : undefined;
}

/** The current user's preferences; none outside an application. */
export function currentRegionalPreferences(): RegionalPreferences {
  try {
    return preferencesSource?.() ?? {};
  } catch {
    return {};
  }
}

const hasTime = (options: Intl.DateTimeFormatOptions): boolean =>
  options.hour !== undefined || options.timeStyle !== undefined;

const isFullDate = (options: Intl.DateTimeFormatOptions): boolean =>
  options.day !== undefined &&
  options.year !== undefined &&
  options.weekday === undefined;

function toNumericDate(
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormatOptions {
  if (options.dateStyle && options.dateStyle !== "short") {
    const { dateStyle: _dateStyle, timeStyle, ...rest } = options;
    return {
      ...rest,
      ...NUMERIC_DATE,
      ...(timeStyle && TIME_STYLE_FIELDS[timeStyle]),
    };
  }
  if (isFullDate(options) && TEXT_MONTHS.includes(options.month ?? "")) {
    return { ...options, ...NUMERIC_DATE };
  }
  return options;
}

function toTextDate(
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormatOptions {
  if (options.dateStyle === "short") return { ...options, dateStyle: "medium" };
  if (isFullDate(options) && NUMERIC_MONTHS.includes(options.month ?? "")) {
    return { ...options, month: "short" };
  }
  return options;
}

const DATE_FORMAT_REWRITES: Record<
  DateFormatPreference,
  (options: Intl.DateTimeFormatOptions) => Intl.DateTimeFormatOptions
> = {
  numeric: toNumericDate,
  text: toTextDate,
};

/**
 * Adds the user's preferences to a set of `Intl.DateTimeFormat` options. What
 * the caller states explicitly wins: a given `timeZone`, `hour12` or
 * `hourCycle` is kept. The date format only rewrites full dates (day, month
 * and year), never a "Sep 27" or a weekday.
 *
 * @param options What the screen asks for
 * @param settings `keepLocalZone` for calendar days computed in the browser
 * @param preferences Defaults to the current user's
 */
export function withRegionalOptions(
  options: Intl.DateTimeFormatOptions,
  settings: RegionalOptionsSettings = {},
  preferences: RegionalPreferences = currentRegionalPreferences(),
): Intl.DateTimeFormatOptions {
  let result = preferences.dateFormat
    ? DATE_FORMAT_REWRITES[preferences.dateFormat](options)
    : { ...options };
  const timeZone =
    (!settings.keepLocalZone && preferences.timeZone) || readerTimeZone();
  if (timeZone && !result.timeZone) {
    result = { ...result, timeZone };
  }
  const statesClock =
    result.hour12 !== undefined || result.hourCycle !== undefined;
  if (preferences.timeFormat && hasTime(result) && !statesClock) {
    result = { ...result, hourCycle: preferences.timeFormat };
  }
  return result;
}

/**
 * The locale the DMS's texts are written in for the interface language
 * `locale`: a bare `en` is `en-GB` (24-hour clock, day before month), a bare
 * `fr` is `fr-FR`. A tag naming its region, or a language the DMS is not
 * translated into, is returned as is.
 */
export function regionalFormatLocale(locale: string): string {
  return DMS_TEXT_LOCALES[locale.toLowerCase()] ?? locale;
}

/** An `Intl.DateTimeFormat` with the user's preferences applied. */
export function regionalDateTimeFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
  settings?: RegionalOptionsSettings,
): Intl.DateTimeFormat {
  return dateTimeFormat(locale, withRegionalOptions(options, settings));
}

/**
 * The calendar day `date` falls on in the user's time zone, as a day count
 * since the epoch: two dates share a day when their numbers are equal, and
 * the difference of two numbers is the number of days between them.
 */
export function regionalDayNumber(
  date: Date,
  preferences: RegionalPreferences = currentRegionalPreferences(),
): number {
  const parts = dateTimeFormat("en-US", {
    timeZone: preferences.timeZone ?? readerTimeZone(),
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return Date.UTC(read("year"), read("month") - 1, read("day")) / DAY_MS;
}

/** `YYYY-MM-DD` of the day `date` falls on in the user's time zone. */
export function regionalDayKey(date: Date): string {
  return new Date(regionalDayNumber(date) * DAY_MS).toISOString().slice(0, 10);
}

interface WeekInfo {
  firstDay: number;
}

type LocaleWithWeekInfo = Intl.Locale & {
  getWeekInfo?: () => WeekInfo;
  weekInfo?: WeekInfo;
};

/**
 * First day of the week of a locale (0 = Sunday … 6 = Saturday). A locale
 * with a region answers for itself where the runtime exposes week data; a
 * bare language tag ("en", "fr") stands for the DMS locales, en-GB and
 * fr-FR, which both start on Monday.
 */
export function localeWeekStart(locale: string): number {
  try {
    const info: LocaleWithWeekInfo = new Intl.Locale(locale);
    if (!info.region) return MONDAY;
    const weekInfo = info.getWeekInfo?.() ?? info.weekInfo;
    if (weekInfo) return weekInfo.firstDay % DAYS_PER_WEEK;
  } catch {
    return MONDAY;
  }
  return MONDAY;
}

/** The user's first day of the week, else the locale's. */
export function regionalWeekStart(
  locale: string,
  preferences: RegionalPreferences = currentRegionalPreferences(),
): number {
  return preferences.weekStart ?? localeWeekStart(locale);
}
