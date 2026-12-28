import { z } from "zod";
import { narrowString } from "../block-registry";
import type {
  CALENDAR_BUILT_IN_FIELDS,
  CALENDAR_SIDEBAR_SECTIONS,
  CALENDAR_TIMELINE_SCALES,
  CALENDAR_VALUE_FIELD_KINDS,
  CALENDAR_VIEW_TYPES,
  CalendarColor,
} from "../calendar";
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

/**
 * The arrays of `calendar.ts` the schema lists the values of. They are handed
 * in, not imported, since `calendar.ts` builds the schema while it loads.
 *
 * @internal
 */
export interface CalendarSchemaConstants {
  viewTypes: typeof CALENDAR_VIEW_TYPES;
  timelineScales: typeof CALENDAR_TIMELINE_SCALES;
  valueFieldKinds: typeof CALENDAR_VALUE_FIELD_KINDS;
  builtInFields: typeof CALENDAR_BUILT_IN_FIELDS;
  sidebarSections: typeof CALENDAR_SIDEBAR_SECTIONS;
}
