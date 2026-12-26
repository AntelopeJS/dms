/**
 * The views of the Calendar contract: what each one draws and the options it
 * takes. A module imports them from `@antelopejs/interface-dms/base/calendar`.
 *
 * Items tagged `@experimental` may change in any minor release.
 *
 * The dashboard's layer keeps a copy of this module.
 *
 * Copied from interface-dms's `base/calendar-views.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { BlockText } from "#dms-core/app/types/composed-text";

/**
 * What a view draws. `day`, `week` and `days` draw a time grid with a column
 * per day, `month` six weeks of day cells, `list` the events under their day,
 * `resources` a time grid with a column per resource, `timeline` a row per
 * resource, and `year` the year of the day shown, a row per month.
 * `resources`, `timeline` and `year` are experimental.
 */
export const CALENDAR_VIEW_TYPES = [
  "day",
  "week",
  "days",
  "month",
  "list",
  "resources",
  "timeline",
  "year",
] as const;

/** What a view draws. See {@link CALENDAR_VIEW_TYPES}. */
export type CalendarViewType = (typeof CALENDAR_VIEW_TYPES)[number];

/**
 * What a column of a `timeline` stands for: an hour, a named slot of the
 * block's `resources.slots`, or a day.
 *
 * @experimental
 */
export const CALENDAR_TIMELINE_SCALES = ["hour", "slot", "day"] as const;

/**
 * What a column of a `timeline` stands for. See {@link CALENDAR_TIMELINE_SCALES}.
 *
 * @experimental
 */
export type CalendarTimelineScale = (typeof CALENDAR_TIMELINE_SCALES)[number];

/** What every view has. */
interface CalendarViewBase {
  /**
   * Defaults to `type`. Two views of one type need their own ids: a view whose
   * id an earlier one has is dropped.
   */
  id?: string;
  /** Defaults to the name of the type ("Week", "List"). */
  label?: BlockText;
}

/** The views that leave days of the week out. */
interface CalendarViewDays extends CalendarViewBase {
  /** Days of the week left out of this view (0 Sunday … 6 Saturday). Defaults to the `time.hiddenDays` of the block. */
  hiddenDays?: number[];
}

/** The views that draw hours of the day. */
interface CalendarViewGrid extends CalendarViewDays {
  /** First hour of this view. Defaults to the `time.dayStart` of the block. */
  dayStart?: string;
  /** Last hour of this view. Defaults to the `time.dayEnd` of the block. */
  dayEnd?: string;
}

/** The views that span a number of days. */
interface CalendarViewSpan {
  /**
   * How many days the view spans, and how many days the previous and next
   * buttons move. Defaults to 3 for `days`, to 30 for `list`, to 1 for
   * `resources` and to 7 for `timeline`.
   */
  days?: number;
}

/** The views that draw a column or a row per resource. */
interface CalendarViewResources {
  /**
   * At most this many resources shown at once. The `resources` section of the
   * sidebar picks which, the first ones by default. Defaults to every resource.
   */
  resourcesAtOnce?: number;
}

/** A time grid of one day. */
export interface CalendarDayView extends CalendarViewGrid {
  type: "day";
}

/** A time grid of one week. */
export interface CalendarWeekView extends CalendarViewGrid {
  type: "week";
}

/** A time grid of a number of days. */
export interface CalendarDaysView extends CalendarViewGrid, CalendarViewSpan {
  type: "days";
}

/** Six weeks of day cells. */
export interface CalendarMonthView extends CalendarViewDays {
  type: "month";
}

/** The events of a number of days, under their day. */
export interface CalendarListView extends CalendarViewDays, CalendarViewSpan {
  type: "list";
}

/**
 * A time grid with a column per resource.
 *
 * @experimental
 */
export interface CalendarResourcesView
  extends CalendarViewGrid, CalendarViewSpan, CalendarViewResources {
  type: "resources";
}

/**
 * A row per resource, with time running left to right.
 *
 * @experimental
 */
export interface CalendarTimelineView
  extends CalendarViewGrid, CalendarViewSpan, CalendarViewResources {
  type: "timeline";
  /**
   * What a column stands for. Defaults to `slot` when the block has
   * `resources.slots`, else to `hour` over one day and to `day` over several.
   * `slot` without slots draws hours.
   */
  scale?: CalendarTimelineScale;
}

/**
 * The calendar year of the day shown, a row per month.
 *
 * @experimental
 */
export interface CalendarYearView extends CalendarViewBase {
  type: "year";
}

/**
 * One way of looking at the calendar, offered in the toolbar's view switcher.
 * The `time` options of the block (`dayStart`, `dayEnd`, `hiddenDays`) apply to
 * every view that draws them, and a value of the view wins for that view. A
 * view takes only the options its type reads.
 */
export type CalendarView =
  | CalendarDayView
  | CalendarWeekView
  | CalendarDaysView
  | CalendarMonthView
  | CalendarListView
  | CalendarResourcesView
  | CalendarTimelineView
  | CalendarYearView;
