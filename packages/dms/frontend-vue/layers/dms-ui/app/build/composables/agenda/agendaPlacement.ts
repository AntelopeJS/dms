import type {
  AgendaDayKey,
  AgendaPlacement,
  AgendaRange,
  ResolvedAgendaOptions,
} from "./agendaModel";
import type { AgendaDropTarget } from "./agendaDragModel";
import { AGENDA_DEFAULT_DURATION_MINUTES } from "./agendaOptions";
import {
  addDays,
  dayStartEpoch,
  MINUTE_MS,
  zonedEpoch,
  zonedMinutes,
} from "./agendaTime";

const MINUTES_PER_HOUR = 60;
const DEFAULT_NEW_MINUTES = 9 * MINUTES_PER_HOUR;
const LATEST_NEW_MINUTES = 23 * MINUTES_PER_HOUR;

/**
 * Where a click on an empty spot creates: a day, or a time with the default
 * length, at the instant under the pointer when the view knows it (the
 * second 02:30 of a fall-back day), or the whole unit under it (a slot of a
 * timeline).
 */
export function placementOfTarget(
  target: AgendaDropTarget,
  options: ResolvedAgendaOptions,
): AgendaPlacement {
  const { timeZone } = options;
  if (target.allDay || target.minutes === undefined) {
    return {
      start: dayStartEpoch(target.day, timeZone),
      end: dayStartEpoch(addDays(target.day, 1), timeZone),
      allDay: true,
    };
  }
  const start =
    target.instant ?? zonedEpoch(target.day, target.minutes, timeZone);
  return {
    start,
    end: target.unitEnd ?? start + AGENDA_DEFAULT_DURATION_MINUTES * MINUTE_MS,
    allDay: false,
  };
}

/**
 * The toolbar's "+ New": the next whole hour of today when the range shows
 * today, else 09:00 on the range's first day, never before `dayStart`. A view
 * that draws whole days (`wholeDay`, the year) gives that day, all day.
 */
export function newEventPlacement(
  range: Pick<AgendaRange, "from" | "to">,
  today: AgendaDayKey,
  now: number,
  options: ResolvedAgendaOptions,
  wholeDay = false,
): AgendaPlacement {
  const isTodayShown = today >= range.from && today <= range.to;
  const day = isTodayShown ? today : range.from;
  if (wholeDay) return placementOfTarget({ day, allDay: true }, options);
  const nextHour =
    (Math.floor(zonedMinutes(now, options.timeZone) / MINUTES_PER_HOUR) + 1) *
    MINUTES_PER_HOUR;
  const minutes = Math.min(
    Math.max(
      isTodayShown ? nextHour : DEFAULT_NEW_MINUTES,
      options.dayStartMinutes,
    ),
    LATEST_NEW_MINUTES,
  );
  return placementOfTarget({ day, minutes }, options);
}
