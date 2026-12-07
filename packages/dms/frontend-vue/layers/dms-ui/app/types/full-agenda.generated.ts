/**
 * The types of the FullAgenda block's contract: the events, calendars and
 * views it draws, and the options it receives. What it posts to its save
 * route and reads back is in `full-agenda-save`.
 *
 * Time model. A timed event's `start` and `end` are ISO instants
 * ("2026-07-01T09:00:00+02:00", "2026-07-01T07:00:00Z"); the agenda draws
 * them in the reader's time zone (their regional preference), or in the
 * block's `timeZone` when set (a store's schedule shown in the store's time).
 * An all-day event's `start` and `end` are days ("2026-10-26"), and its `end`
 * is the LAST day it covers, inclusive: a leave from Monday 26 to Saturday 31
 * is `{ start: "2026-10-26", end: "2026-10-31", allDay: true }`. A timed
 * event's `end` is exclusive (a 09:00–10:00 meeting ends at 10:00).
 * Times of day in the options ("07:00", "18:30") are wall-clock times in the
 * zone the agenda draws in.
 *
 * This module imports types alone, so the dashboard's layer keeps a copy.
 *
 * Copied from interface-dms's `base/full-agenda-types.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { BlockConflictMode } from "./block-save.generated";
import type { FieldCondition } from "../composables/form/types/field";
import type { ActionTarget as ActionTargetSerialized } from "../composables/table-view/types/action-target";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type { JsonValue } from "#dms-core/app/types/json";
import type { Tone } from "#dms-core/app/types/tone";

/** The values of an event's fields, by field. */
export interface AgendaEventData {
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
 * right, over `duration` days, 7 by default, in columns of its `scale`.
 */
export const AGENDA_VIEW_TYPES = [
  "day",
  "week",
  "days",
  "month",
  "list",
  "resources",
  "timeline",
] as const;

/** What a view draws. See {@link AGENDA_VIEW_TYPES}. */
export type AgendaViewType = (typeof AGENDA_VIEW_TYPES)[number];

/**
 * What a column of a `timeline` stands for: an hour, a named slot of the
 * block's `slots`, or a day.
 */
export const AGENDA_TIMELINE_SCALES = ["hour", "slot", "day"] as const;

/** What a column of a `timeline` stands for. See {@link AGENDA_TIMELINE_SCALES}. */
export type AgendaTimelineScale = (typeof AGENDA_TIMELINE_SCALES)[number];

/**
 * The tones of the dashboard, or a CSS colour: a hex, `rgb()`, `hsl()`,
 * `oklch()` or a custom property (`var(--brand-teal)`). An event draws a tint
 * of it behind its text and a solid bar on its edge, in light and dark mode.
 */
export type AgendaColor =
  | Tone
  | `#${string}`
  | `rgb(${string}`
  | `hsl(${string}`
  | `oklch(${string}`
  | `var(--${string})`;

/** A choice of a `select` field or of a facet. */
export interface AgendaFieldOption {
  /** The value kept when the choice is picked. */
  value: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
}

/**
 * One way of looking at the agenda, offered in the toolbar's view switcher.
 * The options of the block (`dayStart`, `hiddenDays`, `slotMinutes`) apply to
 * every view. A value of the view wins for that view.
 */
export interface AgendaView {
  /** Defaults to `type`. Two views of one type need their own ids. */
  id?: string;
  type: AgendaViewType;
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
  scale?: AgendaTimelineScale;
  /**
   * `resources` and `timeline`: at most this many resources shown at once.
   * The `resources` section of the sidebar picks which, the first ones by
   * default. Defaults to every resource. Other views ignore it.
   */
  resourcesAtOnce?: number;
}

/**
 * A named part of the day ("S1" from 08:00 to 10:00, a "Morning" shift). A
 * `timeline` by `slot` draws a column per slot of each day shown and leaves
 * the time between slots out, so an event that outlasts the day's last slot
 * runs on into the next day's first slots. A drop on it snaps to a slot's
 * start. Time grids draw a line at each slot's start.
 */
export interface AgendaSlot {
  id: string;
  label: BlockText;
  /** A time of day, `HH:MM`. */
  start: string;
  /** A time of day, `HH:MM`, after `start`. */
  end: string;
}

/** A group of resources, a folding header of a `resources` or `timeline` view ("Liège store"). */
export interface AgendaResourceGroup {
  id: string;
  label: BlockText;
  /** A dimmed line beside the label. Defaults to none. */
  description?: BlockText;
  /** The group starts folded. Defaults to `false`. */
  collapsed?: boolean;
}

/**
 * Who or what events are planned on: a person, a room, a vehicle. A column of
 * a `resources` view, a row of a `timeline`. Resources come from the
 * `resources` option, from the response of `fetchUrl`, or from both. The
 * response wins for an id that both declare.
 */
export interface AgendaResource {
  id: string;
  label: BlockText;
  /** A dimmed line under the label ("Manager · 38 h"). Defaults to none. */
  description?: BlockText;
  /** The id of its {@link AgendaResourceGroup}. Defaults to none. */
  group?: string;
  /** `false` makes its events read-only and refuses a drop on it, whatever the block allows. Defaults to `true`. */
  editable?: boolean;
}

/**
 * A calendar an event belongs to: its colour, and a line of the legend that
 * shows or hides its events. Calendars come from the `calendars` option, from
 * the response of `fetchUrl`, or from both. The response wins for an id that
 * both declare.
 */
export interface AgendaCalendar {
  id: string;
  label: BlockText;
  /** Defaults to `primary`. */
  color?: AgendaColor;
  /** The name of an icon drawn in the legend. Defaults to none. */
  icon?: string;
  /** `false` makes the events of the calendar read-only, whatever the block allows. Defaults to `true`. */
  editable?: boolean;
}

/** A small round picture or initials (a person). */
export interface AgendaAvatar {
  /** The address of the picture. */
  src?: string;
  /** Drawn when there is no picture. */
  initials?: string;
  /** Defaults to `neutral`. */
  color?: AgendaColor;
}

/** A pill on an event ("Stand by", "Done"). */
export interface AgendaBadge {
  label: BlockText;
  /** Defaults to `neutral`. */
  tone?: Tone;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
}

/** `tentative` draws dashed, `cancelled` struck through and dimmed. */
export type AgendaEventStatus = "confirmed" | "tentative" | "cancelled";

/** How often a recurring event repeats. */
export type AgendaFrequency = "daily" | "weekly" | "monthly" | "yearly";

/**
 * A repeating event, expanded into occurrences by the agenda for the days
 * shown. An occurrence's id is `<event id>@<day of its start>`; editing one
 * asks whether to change this occurrence or the series (`recurringEdit`).
 */
export interface AgendaRecurrence {
  frequency: AgendaFrequency;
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
export interface AgendaEvent {
  id: string;
  title: string;
  start: string;
  /** Defaults to one hour after `start` for a timed event, and to `start` for an all-day one. */
  end?: string;
  allDay?: boolean;
  /** Defaults to none. An event without a calendar is drawn in `primary`. */
  calendarId?: string;
  /**
   * The resources it is planned on. `resources` and `timeline` views draw it
   * on each of them, and leave out an event on none. Defaults to none.
   */
  resourceIds?: string[];
  recurrence?: AgendaRecurrence;
  /**
   * The version of the event that the route drew. The block sends it back with
   * each change of the event (`AgendaChange.revision`), so the route decides
   * the change on what the user saw.
   */
  revision?: string;
  /** The values of the `fields` option, and anything that `{{row.X}}` tokens need. */
  data?: AgendaEventData;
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
  /** Replaces the colour of the calendar of the event. */
  color?: AgendaColor;
  avatar?: AgendaAvatar;
  badges?: AgendaBadge[];
  /** Draws the event dimmed, as a finished task or a follow-up shown for information. Defaults to `false`. */
  muted?: boolean;
  /** Defaults to `confirmed`. */
  status?: AgendaEventStatus;
}

/**
 * What `fetchUrl` answers. The block reads it with `from` and `to` (the first
 * and last day shown, `YYYY-MM-DD`), `view` (the id of the view), `tz` (the
 * zone it draws in), and with `q` and `facet_<id>` when the search and the
 * facets are used.
 */
export interface AgendaData {
  events: AgendaEvent[];
  calendars?: AgendaCalendar[];
  resources?: AgendaResource[];
  resourceGroups?: AgendaResourceGroup[];
}

/** What creates an event: a click or a double click on an empty slot, or dragging over a range. */
export type AgendaCreateTrigger = "click" | "doubleClick" | "drag";

/** Asks, or applies an edit of an occurrence to it alone or to its series. */
export type AgendaRecurringEdit = "ask" | "occurrence" | "series";

/** Overlapping events side by side (each narrower) or stacked with an offset. */
export type AgendaOverlap = "columns" | "stack";

/** Where the details of an event open: a drawer on the right, a modal, or a popover on the event. */
export type AgendaDetailsContainer = "drawer" | "modal" | "popover";

/** How the agenda creates events. */
export interface AgendaCreate {
  /** Defaults to `click`. */
  trigger?: AgendaCreateTrigger;
  /** The label of the "New event" button of the toolbar. Defaults to "New event". */
  buttonLabel?: BlockText;
}

/** The kinds of the fields of the details form. */
export const AGENDA_FIELD_KINDS = [
  "text",
  "longText",
  "boolean",
  "date",
  "datetime",
  "select",
  "richText",
] as const;

/** The kind of a field of the details form. See {@link AGENDA_FIELD_KINDS}. */
export type AgendaFieldKind = (typeof AGENDA_FIELD_KINDS)[number];

/**
 * The event fields that the details form knows without being told. `fields`
 * may list them to order or relabel them, and the form leaves out the ones it
 * does not list. Any other id is a field of the `data` of the event.
 */
export const AGENDA_BUILT_IN_FIELDS = [
  "title",
  "calendarId",
  "resourceIds",
  "allDay",
  "start",
  "end",
  "location",
  "description",
] as const;

/** A field that the details form knows without being told. See {@link AGENDA_BUILT_IN_FIELDS}. */
export type AgendaBuiltInField = (typeof AGENDA_BUILT_IN_FIELDS)[number];

/** A field of the details form. */
export interface AgendaField {
  /** A built-in field ({@link AGENDA_BUILT_IN_FIELDS}) or a key of the `data` of the event. */
  id: string;
  /** Defaults to the label of the built-in field, else to `id`. */
  label?: BlockText;
  /** Defaults to the kind of the built-in field, else to `text`. */
  kind?: AgendaFieldKind;
  /** The choices of a `select` field. */
  options?: AgendaFieldOption[];
  /** The form cannot be saved while the field is empty. Defaults to `false`. */
  required?: boolean;
  placeholder?: BlockText;
}

/**
 * An action on an event, offered in its details and in its right-click menu.
 * `{{row.X}}` takes a field of the event (`id`, `title`, `start`, `end`,
 * `calendarId`, `location`) or a key of its `data`.
 */
export interface AgendaEventActionSerialized {
  id: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
  /** Defaults to `neutral`. */
  tone?: Tone;
  target: ActionTargetSerialized;
  /** Offers the action only on the events whose field holds one of the values listed. Defaults to every event. */
  visibleWhen?: FieldCondition;
}

/**
 * A button of the toolbar. `{{row.from}}`, `{{row.to}}` and `{{row.view}}`
 * take the range and the view shown.
 */
export interface AgendaToolbarActionSerialized {
  id: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
  target: ActionTargetSerialized;
}

/** The parts of the toolbar. Each defaults to `true`, except `datePicker`, `refresh` and `exportIcs`. */
export interface AgendaToolbar {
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
}

/**
 * The sections of the sidebar. `resources` lists the resources by group. A
 * click on one hides or shows its column or row, and in a view with
 * `resourcesAtOnce` it picks the resources shown.
 */
export const AGENDA_SIDEBAR_SECTIONS = [
  "miniCalendar",
  "calendars",
  "resources",
  "upcoming",
  "tip",
] as const;

/** A section of the sidebar. See {@link AGENDA_SIDEBAR_SECTIONS}. */
export type AgendaSidebarSection = (typeof AGENDA_SIDEBAR_SECTIONS)[number];

/** A column beside the views, on the left or on the right. */
export interface AgendaSidebar {
  /** Defaults to `left`. */
  position?: "left" | "right";
  /** In pixels. Defaults to 264. */
  width?: number;
  /** The sections shown, in the order listed. Defaults to `miniCalendar` and `calendars`. */
  sections?: AgendaSidebarSection[];
  /** The text of the `tip` section ("Drag an event to move it"). */
  tip?: BlockText;
}

/** The legend of the calendars. It sits in the sidebar when the sidebar lists `calendars`, and above the views otherwise. */
export interface AgendaLegend {
  /** The heading of the legend. Defaults to "Calendars". */
  title?: BlockText;
  /** A click shows or hides the events of a calendar. Defaults to `true`. */
  toggles?: boolean;
  /** Shows the number of events of each calendar. Defaults to `true`. */
  counts?: boolean;
}

/** A filter of the toolbar over one field of the events. */
export interface AgendaFacet {
  id: string;
  label: BlockText;
  /** An event field (`calendarId`, `location`) or a key of its `data`. */
  field: string;
  options: AgendaFieldOption[];
  /** The filter takes several choices at once. Defaults to `false`. */
  multiple?: boolean;
}

/** What an event shows beyond its title. Each part defaults to `true`, except `description`. */
export interface AgendaEventContent {
  time?: boolean;
  subtitle?: boolean;
  location?: boolean;
  icon?: boolean;
  badges?: boolean;
  avatar?: boolean;
  description?: boolean;
}

/** The details of an event: a drawer, a modal or a popover. */
export interface AgendaDetails {
  /** Defaults to `drawer`. In a narrow container, `popover` opens as a drawer. */
  container?: AgendaDetailsContainer;
  /** Opens the form at once on an editable event, in place of the read view with its Edit button. Defaults to `false`. */
  editDirectly?: boolean;
  /** The width of a drawer, which is the width of a modal of that size. Defaults to 600 pixels. */
  size?: "sm" | "md" | "lg";
}

/** The options of the block as it receives them, with its action targets serialized. */
export interface FullAgendaPropsSerialized {
  title?: BlockText;
  description?: BlockText;

  /** Where events are read from, answering {@link AgendaData}. Takes `{{params.X}}` and `{{query.X}}`. */
  fetchUrl?: string;
  /** Reads `fetchUrl` again on each event of these topics. */
  realtimeTopic?: string | string[];

  /** Where changes are written, receiving an `AgendaSaveRequest` (`full-agenda-save`). Without it, the agenda cannot be edited. */
  saveUrl?: string;
  /** Defaults to `overwrite`. */
  conflicts?: BlockConflictMode;

  calendars?: AgendaCalendar[];
  /** The resources of the `resources` and `timeline` views, in the order drawn. */
  resources?: AgendaResource[];
  /** The groups that `AgendaResource.group` names, in the order drawn. */
  resourceGroups?: AgendaResourceGroup[];
  /** The named parts of the day of a `timeline` by `slot`. See {@link AgendaSlot}. */
  slots?: AgendaSlot[];

  /** Defaults to `["month", "week", "day", "list"]`. A string is a view of that type. */
  views?: (AgendaViewType | AgendaView)[];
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
  overlap?: AgendaOverlap;
  /** Shows an info-bubble on hover with the time, the place and the description. Defaults to `true`. */
  tooltips?: boolean;
  /**
   * `fill` takes the height left to the agenda: the last block of a
   * `fillHeight` page, or a container with a height (a drawer, a modal body).
   * Any other value is a CSS length. Defaults to `fill` on a `fillHeight`
   * page, and to `44rem` elsewhere.
   */
  height?: string;

  /** Creates events from the agenda. `true` for the defaults, `false` for none. Defaults to `true` when `saveUrl` is set. */
  create?: boolean | AgendaCreate;
  details?: AgendaDetails;
  /** The fields of the details form. Defaults to the built-in fields. */
  fields?: AgendaField[];
  /** Defaults to `ask`. */
  recurringEdit?: AgendaRecurringEdit;
  eventActions?: AgendaEventActionSerialized[];
  toolbarActions?: AgendaToolbarActionSerialized[];
  facets?: AgendaFacet[];

  /** `true` for the defaults, `false` for none. Defaults to `true`. */
  sidebar?: boolean | AgendaSidebar;
  /** `true` for the defaults, `false` for none. Defaults to `true`. */
  legend?: boolean | AgendaLegend;
  /** Adds a search over titles, subtitles, places and descriptions, sent as `q`. Defaults to `false`. */
  search?: boolean;
  /** Defaults to every part (see {@link AgendaToolbar}). `false` hides the toolbar. */
  toolbar?: boolean | AgendaToolbar;
  eventContent?: AgendaEventContent;

  /** Seconds an Undo stays offered after a change is written. Defaults to 6. `0` offers none. */
  undoSeconds?: number;
}
