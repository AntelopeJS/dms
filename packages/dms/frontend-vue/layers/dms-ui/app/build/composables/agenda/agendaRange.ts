import { isString } from "#dms-core/app/utils/type-check";

import type {
  AgendaTimelineScale,
  AgendaView,
  AgendaViewType,
} from "../../../types/full-agenda.generated";
import type {
  AgendaDay,
  AgendaDayKey,
  AgendaRange,
  FullAgendaOptions,
  ResolvedAgendaView,
} from "./agendaModel";
import { itemAt } from "./agendaAt";
import {
  addDays,
  addMonths,
  dayKeyOf,
  dayStartEpoch,
  daysBetween,
  DAYS_PER_WEEK,
  isoWeekOf,
  parseDayKey,
  startOfMonth,
  startOfWeek,
  weekdayOf,
} from "./agendaTime";

export const DEFAULT_AGENDA_VIEWS: AgendaViewType[] = [
  "month",
  "week",
  "day",
  "list",
];

const DEFAULT_DURATIONS: Record<AgendaViewType, number> = {
  day: 1,
  week: 7,
  days: 3,
  month: 42,
  list: 30,
  resources: 1,
  timeline: 7,
  year: 365,
};

const DURATION_VIEWS: ReadonlySet<AgendaViewType> = new Set([
  "days",
  "list",
  "resources",
  "timeline",
]);

const RESOURCE_VIEWS: ReadonlySet<AgendaViewType> = new Set([
  "resources",
  "timeline",
]);

/** Whether a view type draws the resources: a column per resource, or a row. */
export const isResourceView = (type: AgendaViewType): boolean =>
  RESOURCE_VIEWS.has(type);

const WIDE_GRID_VIEWS: ReadonlySet<AgendaViewType> = new Set(["week", "days"]);

const MONTH_WEEKS = 6;
const MONTHS_PER_YEAR = 12;
const MAX_DURATION = 366;
const MAX_DAY_WALK = 3660;
const DEFAULT_DAY_START = "00:00";
const DEFAULT_DAY_END = "24:00";
const DEFAULT_SLOT_MINUTES = 30;
const COMPACT_SUFFIX = ":compact";

/** The block options a view falls back on. */
export type AgendaViewDefaults = Pick<
  FullAgendaOptions,
  "hiddenDays" | "dayStart" | "dayEnd" | "slotMinutes" | "slots"
>;

/**
 * The views offered, each with the block's options under its own and the
 * type's defaults under both. `labelOf` names a view that gives no label.
 */
export function resolveAgendaViews(
  views: FullAgendaOptions["views"],
  defaults: AgendaViewDefaults,
  labelOf: (view: AgendaView) => string,
): ResolvedAgendaView[] {
  const list = views?.length ? views : DEFAULT_AGENDA_VIEWS;
  const seen = new Set<string>();
  const resolved: ResolvedAgendaView[] = [];
  for (const entry of list) {
    const view = isString(entry) ? { type: entry } : entry;
    const result = resolveAgendaView(view, defaults, labelOf);
    if (seen.has(result.id)) continue;
    seen.add(result.id);
    resolved.push(result);
  }
  return resolved;
}

/**
 * What a `timeline` column stands for: the scale given, else `slot` when the
 * block has slots, else `hour` over one day and `day` over several. `slot`
 * without slots draws hours.
 */
export function resolveTimelineScale(
  given: AgendaTimelineScale | undefined,
  duration: number,
  hasSlots: boolean,
): AgendaTimelineScale {
  const scale = given ?? (hasSlots ? "slot" : duration > 1 ? "day" : "hour");
  return scale === "slot" && !hasSlots ? "hour" : scale;
}

function resolveAgendaView(
  view: AgendaView,
  defaults: AgendaViewDefaults,
  labelOf: (view: AgendaView) => string,
): ResolvedAgendaView {
  const duration = Math.min(
    Math.max(Math.round(view.duration ?? DEFAULT_DURATIONS[view.type]), 1),
    MAX_DURATION,
  );
  const fixedDuration = DURATION_VIEWS.has(view.type)
    ? duration
    : DEFAULT_DURATIONS[view.type];
  return {
    id: view.id ?? view.type,
    type: view.type,
    label: labelOf(view),
    duration: fixedDuration,
    hiddenDays:
      view.type === "year"
        ? []
        : (view.hiddenDays ?? defaults.hiddenDays ?? []),
    dayStart: view.dayStart ?? defaults.dayStart ?? DEFAULT_DAY_START,
    dayEnd: view.dayEnd ?? defaults.dayEnd ?? DEFAULT_DAY_END,
    slotMinutes:
      view.slotMinutes ?? defaults.slotMinutes ?? DEFAULT_SLOT_MINUTES,
    ...(view.type === "timeline" && {
      scale: resolveTimelineScale(
        view.scale,
        fixedDuration,
        Boolean(defaults.slots?.length),
      ),
    }),
    ...(isResourceView(view.type) &&
      view.resourcesAtOnce !== undefined && {
        resourcesAtOnce: Math.max(Math.floor(view.resourcesAtOnce), 1),
      }),
  };
}

/**
 * The view drawn: the one picked, or in a compact agenda, for a time grid
 * wider than a day, the day view (the one the block offers, else the picked
 * one narrowed to a day).
 */
export function compactAgendaView(
  picked: ResolvedAgendaView,
  views: ResolvedAgendaView[],
): ResolvedAgendaView {
  if (!WIDE_GRID_VIEWS.has(picked.type)) return picked;
  const day = views.find((view) => view.type === "day");
  if (day) return day;
  return {
    ...picked,
    id: `${picked.id}${COMPACT_SUFFIX}`,
    type: "day",
    duration: 1,
  };
}

/** What a range is built with besides the view and its anchor. */
export interface AgendaRangeSettings {
  weekStartsOn: number;
  timeZone: string;
  today: AgendaDayKey;
}

const startsOnWeek = (view: ResolvedAgendaView) =>
  DURATION_VIEWS.has(view.type) && view.duration % DAYS_PER_WEEK === 0;

/** The first day and the number of days a view covers. */
export interface AgendaViewSpan {
  first: AgendaDayKey;
  count: number;
}

/** The first day and the number of days a view covers around its anchor. */
export function viewSpan(
  view: ResolvedAgendaView,
  anchor: AgendaDayKey,
  weekStartsOn: number,
): AgendaViewSpan {
  if (view.type === "week")
    return { first: startOfWeek(anchor, weekStartsOn), count: DAYS_PER_WEEK };
  if (view.type === "month")
    return {
      first: startOfWeek(startOfMonth(anchor), weekStartsOn),
      count: MONTH_WEEKS * DAYS_PER_WEEK,
    };
  if (view.type === "day") return { first: anchor, count: 1 };
  if (view.type === "year") {
    const { year } = parseDayKey(anchor);
    const first = dayKeyOf(year, 1, 1);
    return { first, count: daysBetween(first, dayKeyOf(year + 1, 1, 1)) };
  }
  const first = startsOnWeek(view) ? startOfWeek(anchor, weekStartsOn) : anchor;
  return { first, count: view.duration };
}

/** A day of a range: its bounds in the zone and its calendar facts. */
export function buildAgendaDay(
  key: AgendaDayKey,
  settings: AgendaRangeSettings,
  shownMonth?: number,
): AgendaDay {
  const { year, month, day } = parseDayKey(key);
  return {
    key,
    start: dayStartEpoch(key, settings.timeZone),
    end: dayStartEpoch(addDays(key, 1), settings.timeZone),
    weekday: weekdayOf(key),
    dayOfMonth: day,
    month: month - 1,
    year,
    isToday: key === settings.today,
    inMonth: shownMonth === undefined || shownMonth === month,
    week: isoWeekOf(key),
  };
}

/**
 * The range a view shows around `anchor`: its days, hidden days left out,
 * and its bounds in the zone. A view whose days are all hidden shows them.
 */
export function buildAgendaRange(
  view: ResolvedAgendaView,
  anchor: AgendaDayKey,
  settings: AgendaRangeSettings,
): AgendaRange {
  const { first, count } = viewSpan(view, anchor, settings.weekStartsOn);
  const shownMonth =
    view.type === "month" ? parseDayKey(anchor).month : undefined;
  const hidden = new Set(view.hiddenDays);
  const keys: AgendaDayKey[] = [];
  for (let index = 0; index < count; index++) keys.push(addDays(first, index));
  const shown = keys.filter((key) => !hidden.has(weekdayOf(key)));
  const days = (shown.length ? shown : keys).map((key) =>
    buildAgendaDay(key, settings, shownMonth),
  );
  const firstDay = itemAt(days, 0);
  const lastDay = itemAt(days, days.length - 1);
  return {
    from: firstDay.key,
    to: lastDay.key,
    days,
    start: firstDay.start,
    end: lastDay.end,
  };
}

/** The next day from `key` (backwards with `step` -1) that the view shows. */
export function visibleDay(
  key: AgendaDayKey,
  hiddenDays: number[],
  step: 1 | -1 = 1,
): AgendaDayKey {
  if (hiddenDays.length >= DAYS_PER_WEEK) return key;
  const hidden = new Set(hiddenDays);
  let day = key;
  while (hidden.has(weekdayOf(day))) day = addDays(day, step);
  return day;
}

/** The anchor ‹ (`-1`) or › (`1`) moves to. */
export function stepAnchor(
  view: ResolvedAgendaView,
  anchor: AgendaDayKey,
  step: 1 | -1,
): AgendaDayKey {
  if (view.type === "month") return addMonths(anchor, step);
  if (view.type === "year") return addMonths(anchor, step * MONTHS_PER_YEAR);
  if (view.type === "week") return addDays(anchor, step * DAYS_PER_WEEK);
  const next = addDays(anchor, step * view.duration);
  return startsOnShownDay(view)
    ? visibleDay(next, view.hiddenDays, step)
    : next;
}

/**
 * Whether a view shorter than a week starts on a day it shows: a one-day
 * `day` never lands on a hidden Saturday, where it would show nothing of its
 * own.
 */
export function startsOnShownDay(view: ResolvedAgendaView): boolean {
  if (view.type === "day") return true;
  return DURATION_VIEWS.has(view.type) && view.duration < DAYS_PER_WEEK;
}

/** The day `step` shown days after `day` (hidden weekdays skipped). */
export function shiftShownDay(
  day: AgendaDayKey,
  step: number,
  hiddenDays: readonly number[],
): AgendaDayKey {
  if (hiddenDays.length >= DAYS_PER_WEEK) return addDays(day, step);
  const direction = step < 0 ? -1 : 1;
  let left = Math.abs(step);
  let key = day;
  for (let guard = 0; left > 0 && guard < MAX_DAY_WALK; guard += 1) {
    key = addDays(key, direction);
    if (!hiddenDays.includes(weekdayOf(key))) left -= 1;
  }
  return key;
}
