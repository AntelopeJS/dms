import type { NamedValue } from "vue-i18n";

import type { CalendarFormat, CalendarOccurrence } from "./calendarModel";

const A11Y_PREFIX = "dms.calendar.a11y";

/** What a description is written with. */
export interface CalendarDescribeTools {
  format: Pick<CalendarFormat, "day" | "dayOf" | "time">;
  t: (key: string, params?: NamedValue) => string;
  /** A category's label as text. */
  categoryLabel: (occurrence: CalendarOccurrence) => string;
}

/** The fields of an occurrence that say when it is. */
export type CalendarWhen = Pick<
  CalendarOccurrence,
  "allDay" | "start" | "end" | "startDay" | "endDay"
>;

/** "Monday 26 October 09:00 to 09:15", "Monday 26 October, all day", "26 to 30 October, all day". */
export function describeWhen(
  occurrence: CalendarWhen,
  tools: Pick<CalendarDescribeTools, "format" | "t">,
): string {
  const { format, t } = tools;
  const day = format.day(occurrence.startDay, "long");
  if (!occurrence.allDay && occurrence.startDay !== occurrence.endDay)
    return t(`${A11Y_PREFIX}.timed_days`, {
      from: day,
      start: format.time(occurrence.start),
      to: format.day(format.dayOf(occurrence.end), "long"),
      end: format.time(occurrence.end),
    });
  if (!occurrence.allDay)
    return t(`${A11Y_PREFIX}.timed`, {
      day,
      start: format.time(occurrence.start),
      end: format.time(occurrence.end),
    });
  if (occurrence.startDay === occurrence.endDay)
    return t(`${A11Y_PREFIX}.all_day`, { day });
  return t(`${A11Y_PREFIX}.days`, {
    from: day,
    to: format.day(occurrence.endDay, "long"),
  });
}

/** A chip's aria-label: "Design standup, Monday 26 October 09:00 to 09:15, category Design". */
export function describeOccurrence(
  occurrence: CalendarOccurrence,
  tools: CalendarDescribeTools,
): string {
  const { t } = tools;
  const title = occurrence.event.title;
  const when = describeWhen(occurrence, tools);
  const category = tools.categoryLabel(occurrence);
  const label = category
    ? t(`${A11Y_PREFIX}.event_category`, { title, when, category })
    : t(`${A11Y_PREFIX}.event`, { title, when });
  if (!occurrence.state) return label;
  return `${label}, ${t(`${A11Y_PREFIX}.state_${occurrence.state}`)}`;
}
