import type {
  CalendarDay,
  CalendarDayKey,
  CalendarOccurrence,
} from "./calendarModel";
import { addDays, MINUTES_PER_DAY } from "./calendarTime";

/**
 * How an event shows on one of its days: `allDay` for an all-day event,
 * `single` when it starts and ends on this day, `start` when it starts on
 * this day and runs on, `middle` when it runs through the whole day, `end`
 * when it started earlier and ends on this day.
 */
export type CalendarListPart = "allDay" | "single" | "start" | "middle" | "end";

export interface CalendarListRow {
  key: string;
  occurrence: CalendarOccurrence;
  part: CalendarListPart;
}

export interface CalendarListDay {
  day: CalendarDay;
  rows: CalendarListRow[];
}

const MAX_DAYS_PER_EVENT = 400;

/**
 * The days of `[from, to]` each occurrence covers, indexed by day: an
 * all-day one from its first to its last day, a timed one from the day it
 * starts to the day it ends (a 22:00–02:00 shift covers two days).
 */
export function occurrencesByDay(
  occurrences: readonly CalendarOccurrence[],
  from: CalendarDayKey,
  to: CalendarDayKey,
): Map<CalendarDayKey, CalendarOccurrence[]> {
  const byDay = new Map<CalendarDayKey, CalendarOccurrence[]>();
  for (const occurrence of occurrences) {
    if (occurrence.endDay < from || occurrence.startDay > to) continue;
    let day = occurrence.startDay < from ? from : occurrence.startDay;
    const last = occurrence.endDay > to ? to : occurrence.endDay;
    for (let step = 0; day <= last && step < MAX_DAYS_PER_EVENT; step += 1) {
      const list = byDay.get(day);
      if (list) list.push(occurrence);
      else byDay.set(day, [occurrence]);
      day = addDays(day, 1);
    }
  }
  return byDay;
}

function partOn(
  occurrence: CalendarOccurrence,
  day: CalendarDayKey,
): CalendarListPart {
  if (occurrence.allDay) return "allDay";
  const starts = occurrence.startDay === day;
  const ends = occurrence.endDay === day;
  if (starts && ends) return "single";
  if (starts) return "start";
  if (ends && occurrence.endMinutes < MINUTES_PER_DAY) return "end";
  return "middle";
}

function compareRows(a: CalendarListRow, b: CalendarListRow): number {
  const wholeA = a.part === "allDay" || a.part === "middle" ? 0 : 1;
  const wholeB = b.part === "allDay" || b.part === "middle" ? 0 : 1;
  if (wholeA !== wholeB) return wholeA - wholeB;
  const startA = a.part === "end" ? 0 : a.occurrence.start;
  const startB = b.part === "end" ? 0 : b.occurrence.start;
  return (
    startA - startB ||
    a.occurrence.end - b.occurrence.end ||
    a.occurrence.event.title.localeCompare(b.occurrence.event.title)
  );
}

/** The days of the range that hold events, with their rows in order; empty days are left out. */
export function buildCalendarList(
  days: readonly CalendarDay[],
  occurrences: readonly CalendarOccurrence[],
): CalendarListDay[] {
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return [];
  const byDay = occurrencesByDay(occurrences, first.key, last.key);
  const list: CalendarListDay[] = [];
  for (const day of days) {
    const shown = byDay.get(day.key);
    if (!shown?.length) continue;
    const rows = shown
      .map((occurrence) => ({
        key: `${occurrence.key}|${day.key}`,
        occurrence,
        part: partOn(occurrence, day.key),
      }))
      .sort(compareRows);
    list.push({ day, rows });
  }
  return list;
}
