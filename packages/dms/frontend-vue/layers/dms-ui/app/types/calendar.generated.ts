/**
 * The types of the Calendar block's contract: the events, categories and
 * views it draws, and the options it receives. What it posts to its save
 * route and reads back is in `calendar-save`.
 *
 * Time model. A timed event's `start` and `end` are ISO instants
 * ("2026-07-01T09:00:00+02:00", "2026-07-01T07:00:00Z"); the calendar draws
 * them in the reader's time zone (their regional preference), or in the
 * block's `timeZone` when set (a store's schedule shown in the store's time).
 * An all-day event's `start` and `end` are days ("2026-10-26"), and its `end`
 * is the LAST day it covers, inclusive: a leave from Monday 26 to Saturday 31
 * is `{ start: "2026-10-26", end: "2026-10-31", allDay: true }`. A timed
 * event's `end` is exclusive (a 09:00–10:00 meeting ends at 10:00).
 * Times of day in the options ("07:00", "18:30") are wall-clock times in the
 * zone the calendar draws in.
 *
 * This module imports types alone, so the dashboard's layer keeps a copy.
 *
 * Copied from interface-dms's `base/calendar-types.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { BlockSaveOptions } from "./block-save.generated";
import type { FieldCondition } from "../composables/form/types/field";
import type {
  CalendarResource,
  CalendarResourceGroup,
  CalendarSlot,
  CalendarTimelineScale,
} from "./calendar-resources.generated";
import type { CalendarField, CalendarPropose } from "./calendar-form.generated";
import type { ActionTarget as ActionTargetSerialized } from "../composables/table-view/types/action-target";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type { JsonValue } from "#dms-core/app/types/json";
import type { Tone } from "#dms-core/app/types/tone";

export * from "./calendar-form.generated";
export * from "./calendar-resources.generated";

/** The values of an event's fields, by field. */
export interface CalendarEventData {
  [field: string]: JsonValue;
}

/**
 * What a view draws. `day`, `week` and `days` draw a time grid with a column
 * per day, and `days` spans `duration` days, 3 by default. `month` draws six
 * weeks of day cells with the events as chips, and a day that holds more than
 * three events shows "+N more". `list` lists the events of `duration` days, 30
 * by default, under their day. `resources` draws a time grid with a column per
 * resource, and per resource and day when it spans `duration` days, 1 by
 * default. `timeline` draws a row per resource with time running left to
 * right, over `duration` days, 7 by default, in columns of its `scale`. `year`
 * draws the calendar year of the day shown, a row per month and a cell per
 * day of the month, and its previous and next buttons move by a year.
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
 * The tones of the dashboard, or a CSS colour: a hex, `rgb()`, `hsl()`,
 * `oklch()` or a custom property (`var(--brand-teal)`). An event draws a tint
 * of it behind its text and a solid bar on its edge, in light and dark mode.
 */
export type CalendarColor =
  | Tone
  | `#${string}`
  | `rgb(${string}`
  | `hsl(${string}`
  | `oklch(${string}`
  | `var(--${string})`;

/** A choice of a `select` field or of a facet. */
export interface CalendarFieldOption {
  /** The value kept when the choice is picked. */
  value: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
}

/**
 * One way of looking at the calendar, offered in the toolbar's view switcher.
 * The options of the block (`dayStart`, `hiddenDays`, `slotMinutes`) apply to
 * every view. A value of the view wins for that view.
 */
export interface CalendarView {
  /** Defaults to `type`. Two views of one type need their own ids. */
  id?: string;
  type: CalendarViewType;
  /** Defaults to the name of the type ("Week", "List"). */
  label?: BlockText;
  /**
   * How many days the view spans, and how many days the previous and next
   * buttons move. Only `days`, `list`, `resources` and `timeline` read it. It
   * defaults to 3 for `days`, to 30 for `list`, to 1 for `resources` and to 7
   * for `timeline`.
   */
  duration?: number;
  /** Days of the week left out of this view (0 Sunday … 6 Saturday). Defaults to the `hiddenDays` of the block. */
  hiddenDays?: number[];
  /** First hour of the time grid of this view. Defaults to the `dayStart` of the block. */
  dayStart?: string;
  /** Last hour of the time grid of this view. Defaults to the `dayEnd` of the block. */
  dayEnd?: string;
  /** Grid lines every N minutes in this view. Defaults to the `slotMinutes` of the block. */
  slotMinutes?: number;
  /**
   * What a column of a `timeline` stands for. Defaults to `slot` when the
   * block has `slots`, else to `hour` over one day and to `day` over several.
   * `slot` without `slots` draws hours. Other views ignore it.
   */
  scale?: CalendarTimelineScale;
  /**
   * `resources` and `timeline`: at most this many resources shown at once.
   * The `resources` section of the sidebar picks which, the first ones by
   * default. Defaults to every resource. Other views ignore it.
   */
  resourcesAtOnce?: number;
}

/**
 * A category an event belongs to: its colour, and a line of the legend that
 * shows or hides its events. Categories come from the `categories` option, from
 * the response of `fetchUrl`, or from both. The response wins for an id that
 * both declare.
 */
export interface CalendarCategory {
  id: string;
  label: BlockText;
  /** Defaults to `primary`. */
  color?: CalendarColor;
  /** The name of an icon drawn in the legend. Defaults to none. */
  icon?: string;
  /** `false` makes the events of the category read-only, whatever the block allows. Defaults to `true`. */
  editable?: boolean;
}

/** A small round picture or initials (a person). */
export interface CalendarAvatar {
  /** The address of the picture. */
  src?: string;
  /** Drawn when there is no picture. */
  initials?: string;
  /** Defaults to `neutral`. */
  color?: CalendarColor;
}

/** A pill on an event ("Stand by", "Done"). */
export interface CalendarBadge {
  label: BlockText;
  /** Defaults to `neutral`. */
  tone?: Tone;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
}

/** `tentative` draws dashed, `cancelled` struck through and dimmed. */
export type CalendarEventStatus = "confirmed" | "tentative" | "cancelled";

/** How often a recurring event repeats. */
export type CalendarFrequency = "daily" | "weekly" | "monthly" | "yearly";

/**
 * A repeating event, expanded into occurrences by the calendar for the days
 * shown. An occurrence's id is `<event id>@<day of its start>`; editing one
 * asks whether to change this occurrence or the series (`recurringEdit`).
 */
export interface CalendarRecurrence {
  frequency: CalendarFrequency;
  /** Every `interval` days / weeks / months / years. Defaults to 1. */
  interval?: number;
  /** `weekly`: the days of the week it falls on (0 Sunday … 6 Saturday). Defaults to the start's. */
  weekdays?: number[];
  /** Last day it may fall on, inclusive. */
  until?: string;
  /** How many occurrences in all. */
  count?: number;
  /** Days left out of the series (moved or cancelled occurrences). */
  exceptions?: string[];
  /**
   * The zone the series keeps its wall clock and its days in (IANA): a 09:00
   * standup stays at 09:00 there across clock changes, and `weekdays`,
   * `until`, `exceptions` and an occurrence's day are days of that zone.
   * Defaults to the block's `timeZone`, else the reader's — set it whenever
   * readers may sit in another zone than the route.
   */
  timeZone?: string;
}

/** One event. See the time model at the top of this file. */
export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  /** Defaults to one hour after `start` for a timed event, and to `start` for an all-day one. */
  end?: string;
  allDay?: boolean;
  /** Defaults to none. An event without a category is drawn in `primary`. */
  categoryId?: string;
  /**
   * The resources it is planned on. `resources` and `timeline` views draw it
   * on each of them, and leave out an event on none. Defaults to none.
   */
  resourceIds?: string[];
  recurrence?: CalendarRecurrence;
  /**
   * The version of the event that the route drew. The block sends it back with
   * each change of the event (`CalendarChange.revision`), so the route decides
   * the change on what the user saw.
   */
  revision?: string;
  /** The values of the `fields` option, and anything that `{{row.X}}` tokens need. */
  data?: CalendarEventData;
  /** `false` makes the event neither moved, resized, edited nor deleted, whatever its other flags say. Defaults to `true`. */
  editable?: boolean;
  /** `false` lets the event be resized but not moved. Defaults to `true`. */
  startEditable?: boolean;
  /** `false` lets the event be moved but not resized. Defaults to `true`. */
  durationEditable?: boolean;
  /** `false` keeps the event from being deleted. Defaults to `true`. */
  deletable?: boolean;
  /** The second line of the event. Defaults to none. */
  subtitle?: string;
  location?: string;
  /** Plain text or HTML, shown in the details. */
  description?: string;
  /** The name of an icon drawn on the event. Defaults to none. */
  icon?: string;
  /** Replaces the colour of the category of the event. */
  color?: CalendarColor;
  avatar?: CalendarAvatar;
  badges?: CalendarBadge[];
  /** Draws the event dimmed, as a finished task or a follow-up shown for information. Defaults to `false`. */
  muted?: boolean;
  /** Defaults to `confirmed`. */
  status?: CalendarEventStatus;
}

/**
 * What `fetchUrl` answers. The block reads it with `from` and `to` (the first
 * and last day shown, `YYYY-MM-DD`), `view` (the id of the view), `tz` (the
 * zone it draws in), and with `q` and `facet_<id>` when the search and the
 * facets are used.
 */
export interface CalendarData {
  events: CalendarEvent[];
  categories?: CalendarCategory[];
  resources?: CalendarResource[];
  resourceGroups?: CalendarResourceGroup[];
}

/** What creates an event: a click or a double click on an empty slot, or dragging over a range. */
export type CalendarCreateTrigger = "click" | "doubleClick" | "drag";

/** Asks, or applies an edit of an occurrence to it alone or to its series. */
export type CalendarRecurringEdit = "ask" | "occurrence" | "series";

/** Overlapping events side by side (each narrower) or stacked with an offset. */
export type CalendarOverlap = "columns" | "stack";

/** Where the details of an event open: a drawer on the right, a modal, or a popover on the event. */
export type CalendarDetailsContainer = "drawer" | "modal" | "popover";

/** How the calendar creates events. */
export interface CalendarCreate {
  /** Defaults to `click`. */
  trigger?: CalendarCreateTrigger;
  /** The label of the "New event" button of the toolbar. Defaults to "New event". */
  buttonLabel?: BlockText;
}

/**
 * An action on an event, offered in its details.
 * `{{row.X}}` takes a field of the event (`id`, `title`, `start`, `end`,
 * `categoryId`, `location`) or a key of its `data`.
 */
export interface CalendarEventActionSerialized {
  id: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
  /** Defaults to `neutral`. */
  tone?: Tone;
  target: ActionTargetSerialized;
  /** Offers the action only on the events whose field holds one of the values listed. Defaults to every event. */
  visibleWhen?: FieldCondition;
  /**
   * One letter: Shift and that letter runs the action on the event that has
   * the focus, where the action is offered. Defaults to none.
   */
  shortcut?: string;
}

/**
 * A button of the toolbar. `{{row.from}}`, `{{row.to}}` and `{{row.view}}`
 * take the range and the view shown.
 */
export interface CalendarToolbarActionSerialized {
  id: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
  target: ActionTargetSerialized;
}

/** The parts of the toolbar. Each defaults to `true`, except `datePicker`, `refresh`, `exportIcs` and `print`. */
export interface CalendarToolbar {
  title?: boolean;
  today?: boolean;
  navigation?: boolean;
  /** Hidden when the block offers one view. */
  viewSwitcher?: boolean;
  /** A click on the period opens a calendar to jump to a day. */
  datePicker?: boolean;
  refresh?: boolean;
  /** Downloads the events shown as an `.ics` file. */
  exportIcs?: boolean;
  /** Prints the period shown on an A4 landscape sheet. Without it, printing the page keeps the page's own sheet. */
  print?: boolean;
}

/**
 * The sections of the sidebar. `resources` lists the resources by group. A
 * click on one hides or shows its column or row, and in a view with
 * `resourcesAtOnce` it picks the resources shown.
 */
export const CALENDAR_SIDEBAR_SECTIONS = [
  "miniCalendar",
  "categories",
  "resources",
  "upcoming",
  "tip",
] as const;

/** A section of the sidebar. See {@link CALENDAR_SIDEBAR_SECTIONS}. */
export type CalendarSidebarSection = (typeof CALENDAR_SIDEBAR_SECTIONS)[number];

/** A column beside the views, on the left or on the right. */
export interface CalendarSidebar {
  /** Defaults to `left`. */
  position?: "left" | "right";
  /** In pixels. Defaults to 264. */
  width?: number;
  /** The sections shown, in the order listed. Defaults to `miniCalendar` and `categories`. */
  sections?: CalendarSidebarSection[];
  /** The text of the `tip` section ("Drag an event to move it"). */
  tip?: BlockText;
}

/** The legend of the categories. It sits in the sidebar when the sidebar lists `categories`, and above the views otherwise. */
export interface CalendarLegend {
  /** The heading of the legend. Defaults to "Categories". */
  title?: BlockText;
  /** A click shows or hides the events of a category. Defaults to `true`. */
  toggles?: boolean;
  /** Shows the number of events of each category. Defaults to `true`. */
  counts?: boolean;
}

/** A filter of the toolbar over one field of the events. */
export interface CalendarFacet {
  id: string;
  label: BlockText;
  /** An event field (`categoryId`, `location`) or a key of its `data`. */
  field: string;
  options: CalendarFieldOption[];
  /** The filter takes several choices at once. Defaults to `false`. */
  multiple?: boolean;
}

/** What an event shows beyond its title. Each part defaults to `true`, except `description`. */
export interface CalendarEventContent {
  time?: boolean;
  subtitle?: boolean;
  location?: boolean;
  icon?: boolean;
  badges?: boolean;
  avatar?: boolean;
  description?: boolean;
}

/** The details of an event: a drawer, a modal or a popover. */
export interface CalendarDetails {
  /** Defaults to `drawer`. In a narrow container, `popover` opens as a drawer. */
  container?: CalendarDetailsContainer;
  /** Opens the form at once on an editable event, in place of the read view with its Edit button. Defaults to `false`. */
  editDirectly?: boolean;
  /** The width of a drawer, which is the width of a modal of that size. Defaults to 600 pixels. */
  size?: "sm" | "md" | "lg";
}

/** The options of the block as it receives them, with its action targets serialized. */
export interface CalendarPropsSerialized extends BlockSaveOptions {
  title?: BlockText;
  description?: BlockText;

  /** Where events are read from, answering {@link CalendarData}. Takes `{{params.X}}` and `{{query.X}}`. */
  fetchUrl?: string;
  /** Reads `fetchUrl` again on each event of these topics. */
  realtimeTopic?: string | string[];

  /** Where changes are written, receiving an `CalendarSaveRequest` (`calendar-save`). Without it, the calendar cannot be edited. */
  saveUrl?: string;

  categories?: CalendarCategory[];
  /** The resources of the `resources` and `timeline` views, in the order drawn. */
  resources?: CalendarResource[];
  /** The groups that `CalendarResource.group` names, in the order drawn. */
  resourceGroups?: CalendarResourceGroup[];
  /** The named parts of the day of a `timeline` by `slot`. See {@link CalendarSlot}. */
  slots?: CalendarSlot[];

  /** Defaults to `["month", "week", "day", "list"]`. A string is a view of that type. */
  views?: (CalendarViewType | CalendarView)[];
  /** The id of a view. Defaults to the first view. */
  initialView?: string;
  /** 0 Sunday, 1 Monday, 6 Saturday. Defaults to the regional preference of the reader. */
  weekStartsOn?: 0 | 1 | 6;
  /** An IANA zone (`Europe/Brussels`). Defaults to the zone of the reader. */
  timeZone?: string;
  /** Days of the week left out of every view (0 Sunday … 6 Saturday): `[0, 6]` for a working week. Defaults to none. */
  hiddenDays?: number[];

  /** First hour of time grids. Defaults to `00:00`. */
  dayStart?: string;
  /** Last hour of time grids. Defaults to `24:00`. */
  dayEnd?: string;
  /** Grid lines every N minutes. Defaults to 30. */
  slotMinutes?: number;
  /** Pixels per hour in time grids. Defaults to 48. */
  hourHeight?: number;
  /** Where time grids open scrolled to. Defaults to `08:00`, or to `dayStart` when that is later. */
  scrollTime?: string;
  /** Shows week numbers in `month`, in `week` and in the mini calendar. Defaults to `false`. */
  weekNumbers?: boolean;
  /** Defaults to `columns`. */
  overlap?: CalendarOverlap;
  /** Shows an info-bubble on hover with the time, the place and the description. Defaults to `true`. */
  tooltips?: boolean;
  /**
   * `fill` takes the height left to the calendar: the last block of a
   * `fillHeight` page, or a container with a height (a drawer, a modal body).
   * Any other value is a CSS length. Defaults to `fill` on a `fillHeight`
   * page, and to `44rem` elsewhere.
   */
  height?: string;

  /** Creates events from the calendar. `true` for the defaults, `false` for none. Defaults to `true` when `saveUrl` is set. */
  create?: boolean | CalendarCreate;
  details?: CalendarDetails;
  /** The fields of the details form. Defaults to the built-in fields. */
  fields?: CalendarField[];
  /** Defaults to `ask`. */
  recurringEdit?: CalendarRecurringEdit;
  eventActions?: CalendarEventActionSerialized[];
  toolbarActions?: CalendarToolbarActionSerialized[];
  facets?: CalendarFacet[];

  /** `true` for the defaults, `false` for none. Defaults to `true`. */
  sidebar?: boolean | CalendarSidebar;
  /** `true` for the defaults, `false` for none. Defaults to `true`. */
  legend?: boolean | CalendarLegend;
  /** Adds a search over titles, subtitles, places and descriptions, sent as `q`. Defaults to `false`. */
  search?: boolean;
  /** Defaults to every part (see {@link CalendarToolbar}). `false` hides the toolbar. */
  toolbar?: boolean | CalendarToolbar;
  eventContent?: CalendarEventContent;

  /** Opens the form of a new event on a slot that `propose.url` answers, when the page's query carries `propose.param`. Defaults to none. */
  propose?: CalendarPropose;
}
