import { z } from "zod";
import { narrowString } from "../block-registry";
import type { CalendarColor } from "../calendar-types";
import { TONES } from "../types/tone";

/**
 * A time of day, `HH:MM`, up to `24:00`. A schema of its own for each option,
 * since an option's label is attached to the schema.
 *
 * @internal
 */
export const timeOfDay = () =>
  z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, "A time of day, HH:MM");

/**
 * A day of the week, 0 being Sunday.
 *
 * @internal
 */
export const weekday = z.number().int().min(0).max(6);

const CSS_COLOR_PREFIXES = ["#", "rgb(", "hsl(", "oklch(", "var(--"];

function isCalendarColor(value: string): boolean {
  return (
    TONES.some((tone) => tone === value) ||
    CSS_COLOR_PREFIXES.some((prefix) => value.startsWith(prefix))
  );
}

/**
 * The schema of an {@link CalendarColor}: a tone, or a CSS colour written as a
 * hex, `rgb(`, `hsl(`, `oklch(` or `var(--`.
 *
 * @internal
 */
export const calendarColor = () =>
  narrowString<CalendarColor>().refine(
    isCalendarColor,
    "A tone, or a CSS colour: a hex, rgb(), hsl(), oklch() or var(--name)",
  );

/**
 * Whether `value` names an IANA time zone that the runtime knows.
 *
 * @internal
 */
export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
