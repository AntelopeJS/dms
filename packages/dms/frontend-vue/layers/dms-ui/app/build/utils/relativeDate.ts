import { isString } from "../../../../dms-core/app/utils/type-check";
import { formatRelativeDistance } from "#dms-core/app/utils/formatter";
import { regionalDateTimeFormat } from "#dms-core/app/utils/regional";

function capitalize(text: string): string {
  return text ? `${text.charAt(0).toLocaleUpperCase()}${text.slice(1)}` : text;
}

/**
 * "2 hr. ago", "Yesterday", "In 5 days": the distance between `date` and
 * `now`, in the largest unit that keeps it a whole number, past or future.
 */
export function formatRelativeDate(
  date: string | number | Date,
  locale: string,
  now: number = Date.now(),
): string {
  return capitalize(
    formatRelativeDistance(date, locale, { style: "short", now }),
  );
}

const DAY_MONTH_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
};
const YEAR_FORMAT: Intl.DateTimeFormatOptions = { year: "numeric" };

/**
 * "Sep 27": day and short month, read against `now`; a date of another year
 * ("Apr 2, 2018") names its year as well. `zone` reads `date` in another time
 * zone than the reader's.
 */
export function formatDayMonth(
  date: string | number | Date,
  locale: string,
  now: number = Date.now(),
  zone: Pick<Intl.DateTimeFormatOptions, "timeZone"> = {},
): string {
  const day = new Date(date);

  const yearOf = (options: Intl.DateTimeFormatOptions, at: Date | number) =>
    regionalDateTimeFormat(locale, { ...YEAR_FORMAT, ...options }).format(at);
  const isOtherYear = yearOf(zone, day) !== yearOf({}, now);
  return regionalDateTimeFormat(locale, {
    ...DAY_MONTH_FORMAT,
    ...(isOtherYear && YEAR_FORMAT),
    ...zone,
  }).format(day);
}

/** First word of a name, for "Sep 27 · by Camille". */
export function firstNameOf(name: Parameters<typeof isString>[0]): string {
  return isString(name) ? (name.trim().split(/\s+/)[0] ?? "") : "";
}
