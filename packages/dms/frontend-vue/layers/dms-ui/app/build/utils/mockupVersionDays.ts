import {
  regionalDateTimeFormat,
  regionalDayKey,
} from "#dms-core/app/utils/regional";
import { calendarDaysAgo } from "../components/activity-feed/activityFeedDays";

/** A run of versions written on one calendar day, newest first. */
export interface MockupVersionDay<Entry> {
  /** `YYYY-MM-DD`, in the reader's time zone. */
  key: string;
  /** "Today", "Yesterday", else the weekday and date ("Sunday, November 29"). */
  title: string;
  versions: Entry[];
}

export interface MockupVersionDayLabels {
  today: string;
  yesterday: string;
}

/** The day a version was written on as the history titles it: "today", "yesterday", else the weekday and date; empty when its time does not read. */
export function versionDayTitle(
  at: string,
  locale: string,
  labels: MockupVersionDayLabels,
  now: Date = new Date(),
): string {
  return groupVersionsByDay([{ at }], locale, labels, now)[0]?.title ?? "";
}

/**
 * Splits versions, newest first, into the calendar days they were written
 * on, keeping their order. A version whose time does not read joins the
 * previous day, since the list is ordered by number, not by time.
 */
export function groupVersionsByDay<Entry extends { at: string }>(
  versions: readonly Entry[],
  locale: string,
  labels: MockupVersionDayLabels,
  now: Date = new Date(),
): MockupVersionDay<Entry>[] {
  const days: MockupVersionDay<Entry>[] = [];
  for (const version of versions) {
    const date = new Date(version.at);
    const last = days.at(-1);
    if (Number.isNaN(date.getTime())) {
      if (last) last.versions.push(version);
      else days.push({ key: "", title: "", versions: [version] });
      continue;
    }
    const key = regionalDayKey(date);
    if (last?.key === key) {
      last.versions.push(version);
      continue;
    }
    const daysAgo = calendarDaysAgo(date, now);
    const title =
      daysAgo === 0
        ? labels.today
        : daysAgo === 1
          ? labels.yesterday
          : regionalDateTimeFormat(locale, {
              weekday: "long",
              month: "long",
              day: "numeric",
            }).format(date);
    days.push({ key, title, versions: [version] });
  }
  return days;
}
