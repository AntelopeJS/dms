import { computed } from "vue";
import { remembered } from "#dms-core/app/utils/regional";
import type {
  CalendarDayKey,
  CalendarFormat,
  CalendarViewRange,
  ResolvedCalendarView,
} from "./calendarModel";
import { parseDayKey, zonedDayKey } from "./calendarTime";

/** The day styles `CalendarFormat.day` writes. */
export type CalendarDayStyle =
  "short" | "medium" | "long" | "date" | "weekday" | "weekdayShort";

const DAY_STYLES: Record<CalendarDayStyle, Intl.DateTimeFormatOptions> = {
  short: { weekday: "short", day: "numeric" },
  medium: { weekday: "short", day: "numeric", month: "short" },
  long: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  date: { day: "numeric", month: "long", year: "numeric" },
  weekday: { weekday: "long" },
  weekdayShort: { weekday: "short" },
};

const MINUTES_PER_HOUR = 60;
const UTC = "UTC";
const formatters = new Map<string, Intl.DateTimeFormat>();
const SPACES = /[\u00A0\u2009\u202F]/g;

/**
 * A formatted text with plain spaces: Node's ICU and a browser's put thin
 * or narrow spaces in different places (around a range's dash, before
 * "AM"), and a server render must read as the browser's.
 */
export function plainSpaces(text: string): string {
  return text.replace(SPACES, " ");
}

function formatter(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  return remembered(
    formatters,
    key,
    () => new Intl.DateTimeFormat(locale, options),
  );
}

const dayDate = (key: CalendarDayKey) => {
  const { year, month, day } = parseDayKey(key);
  return new Date(Date.UTC(year, month - 1, day, 12));
};

/** What the formats are written with. */
export interface CalendarFormatSettings {
  locale: string;
  timeZone: string;
  /** `h12` for a 12-hour clock. */
  hourCycle: "h12" | "h23";
}

/** A time of day ("09:30", "9:30 AM"). */
export function formatCalendarTime(
  epoch: number,
  settings: CalendarFormatSettings,
): string {
  const twelve = settings.hourCycle === "h12";
  const text = formatter(settings.locale, {
    timeZone: settings.timeZone,
    hour: twelve ? "numeric" : "2-digit",
    minute: "2-digit",
    hourCycle: settings.hourCycle,
  }).format(epoch);
  return plainSpaces(text);
}

/** "09:30 – 10:15", or the start alone. */
export function formatCalendarTimeRange(
  start: number,
  end: number | undefined,
  settings: CalendarFormatSettings,
): string {
  const from = formatCalendarTime(start, settings);
  return end === undefined
    ? from
    : `${from} – ${formatCalendarTime(end, settings)}`;
}

/** A day in one of the styles ("Mon 28", "Monday 28 September 2026"). */
export function formatCalendarDay(
  key: CalendarDayKey,
  style: CalendarDayStyle,
  locale: string,
): string {
  return plainSpaces(
    formatter(locale, { ...DAY_STYLES[style], timeZone: UTC }).format(
      dayDate(key),
    ),
  );
}

/** "September 2026" (`month` 0–11). */
export function formatCalendarMonth(
  year: number,
  month: number,
  locale: string,
): string {
  return plainSpaces(
    formatter(locale, {
      month: "long",
      year: "numeric",
      timeZone: UTC,
    }).format(new Date(Date.UTC(year, month, 1, 12))),
  );
}

/** "September" (`month` 0–11). */
export function formatCalendarMonthName(month: number, locale: string): string {
  return plainSpaces(
    formatter(locale, { month: "long", timeZone: UTC }).format(
      new Date(Date.UTC(2000, month, 1, 12)),
    ),
  );
}

/** "2026". */
export function formatCalendarYear(year: number, locale: string): string {
  return plainSpaces(
    formatter(locale, { year: "numeric", timeZone: UTC }).format(
      new Date(Date.UTC(year, 0, 1, 12)),
    ),
  );
}

/** Two days as one span ("28 Sep – 4 Oct 2026", "19–25 Oct 2026"). */
export function formatCalendarDaySpan(
  from: CalendarDayKey,
  to: CalendarDayKey,
  locale: string,
): string {
  const span = formatter(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: UTC,
  });
  if (from === to) return plainSpaces(span.format(dayDate(from)));
  return plainSpaces(span.formatRange(dayDate(from), dayDate(to)));
}

/** The toolbar's period for a view's range around its anchor. */
export function formatCalendarPeriod(
  view: ResolvedCalendarView,
  range: CalendarViewRange,
  anchor: CalendarDayKey,
  locale: string,
): string {
  const { year, month } = parseDayKey(anchor);
  if (view.type === "month")
    return formatCalendarMonth(year, month - 1, locale);
  if (view.type === "year") return formatCalendarYear(year, locale);
  if (view.type === "day") return formatCalendarDay(range.from, "long", locale);
  return formatCalendarDaySpan(range.from, range.to, locale);
}

/** A length of time ("45 min", "2 h", "1 h 30"). */
export function formatCalendarDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  const hours = Math.floor(whole / MINUTES_PER_HOUR);
  const rest = whole % MINUTES_PER_HOUR;
  if (!hours) return `${rest} min`;
  if (!rest) return `${hours} h`;
  return `${hours} h ${String(rest).padStart(2, "0")}`;
}

/** What `createCalendarFormat` reads, each at every call. */
export interface CalendarFormatSources {
  settings: () => CalendarFormatSettings;
  /** The view, range and anchor the toolbar's period is of. */
  period: () => {
    view: ResolvedCalendarView;
    range: CalendarViewRange;
    anchor: CalendarDayKey;
  };
}

/** The calendar's formats, bound to the reader's locale and clock and the calendar's zone. */
export function createCalendarFormat(
  sources: CalendarFormatSources,
): CalendarFormat {
  const locale = computed(() => sources.settings().locale);
  return {
    locale,
    time: (epoch) => formatCalendarTime(epoch, sources.settings()),
    timeRange: (start, end) =>
      formatCalendarTimeRange(start, end, sources.settings()),
    day: (key, style) => formatCalendarDay(key, style, locale.value),
    dayOf: (epoch) => zonedDayKey(epoch, sources.settings().timeZone),
    month: (year, month) => formatCalendarMonth(year, month, locale.value),
    monthName: (month) => formatCalendarMonthName(month, locale.value),
    title: computed(() => {
      const { view, range, anchor } = sources.period();
      return formatCalendarPeriod(view, range, anchor, locale.value);
    }),
    duration: formatCalendarDuration,
  };
}
