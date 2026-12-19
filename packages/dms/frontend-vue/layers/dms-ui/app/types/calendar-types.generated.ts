/**
 * The data of the Calendar contract: the events, categories, views and
 * resources the block draws, the fields of its details form, and what it posts
 * to its save route and reads back. A module imports them from
 * `@antelopejs/interface-dms/base/calendar`, which re-exports this module.
 *
 * Time model. A timed event's `start` and `end` are ISO instants
 * ("2026-07-01T09:00:00+02:00", "2026-07-01T07:00:00Z"), drawn in the reader's
 * time zone or in the block's `time.zone`. An all-day event's `start` and `end`
 * are days ("2026-10-26"), and its `end` is the LAST day it covers, inclusive:
 * a leave from Monday 26 to Saturday 31 is
 * `{ start: "2026-10-26", end: "2026-10-31", allDay: true }`. A timed event's
 * `end` is exclusive (a 09:00–10:00 meeting ends at 10:00). Times of day in the
 * options ("07:00") are wall-clock times in the zone the calendar draws in.
 *
 * Items tagged `@experimental` may change in any minor release.
 *
 * The dashboard's layer keeps a copy of this module.
 *
 * Copied from interface-dms's `base/calendar-types.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { BlockSaveRequest, BlockSaveResponse } from "./block-save.generated";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type { JsonValue } from "#dms-core/app/types/json";
import type { Tone } from "#dms-core/app/types/tone";

/** The values of an event's fields, by field. */
export interface CalendarEventData {
  [field: string]: JsonValue;
}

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

/**
 * A tone of the dashboard, or a CSS colour: a hex, `rgb()`, `hsl()`, `oklch()`
 * or a custom property (`var(--brand-teal)`). An event draws a tint of it and a
 * solid bar on its edge.
 */
export type CalendarColor =
  | Tone
  | `#${string}`
  | `rgb(${string}`
  | `hsl(${string}`
  | `oklch(${string}`
  | `var(--${string})`;

/** A choice of a `select` field or of a quick filter. */
export interface CalendarFieldOption {
  /** The value kept when the choice is picked. */
  value: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
}

/** What every view has. */
interface CalendarViewBase {
  /** Defaults to `type`. Two views of one type need their own ids. */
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

/**
 * A category an event belongs to: its colour, and a line of the legend that
 * shows or hides its events. Categories come from the `categories` option, from
 * the response of `source.fetchUrl`, or from both. The response wins for an id
 * that both declare.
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

/**
 * A small round picture or initials (a person).
 *
 * @experimental
 */
export interface CalendarAvatar {
  /** The address of the picture. */
  src?: string;
  /** Drawn when there is no picture. */
  initials?: string;
  /** Defaults to `neutral`. */
  color?: CalendarColor;
}

/**
 * A pill on an event ("Stand by", "Done").
 *
 * @experimental
 */
export interface CalendarBadge {
  label: BlockText;
  /** Defaults to `neutral`. */
  tone?: Tone;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
}

/** `tentative` draws dashed, `cancelled` struck through and dimmed. */
export type CalendarEventStatus = "confirmed" | "tentative" | "cancelled";

/**
 * How often a recurring event repeats.
 *
 * @experimental
 */
export type CalendarFrequency = "daily" | "weekly" | "monthly" | "yearly";

/**
 * A repeating event, expanded into occurrences by the calendar for the days
 * shown. An occurrence's id is `<event id>@<day of its start>`; editing one
 * asks whether to change this occurrence or the series (`recurrence.edit`).
 *
 * @experimental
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
   * The IANA zone the series keeps its wall clock and its days in: a 09:00
   * standup stays at 09:00 there across clock changes. Defaults to the block's
   * `time.zone`, else the reader's.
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
   *
   * @experimental
   */
  resourceIds?: string[];
  /** @experimental */
  recurrence?: CalendarRecurrence;
  /** The version the route drew. The block sends it back with each change (`CalendarChange.revision`). */
  revision?: string;
  /** The values of the `editing.fields` option, and anything that `{{row.X}}` tokens need. */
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
  /** @experimental */
  avatar?: CalendarAvatar;
  /** @experimental */
  badges?: CalendarBadge[];
  /**
   * Draws the event dimmed. Defaults to `false`.
   *
   * @experimental
   */
  muted?: boolean;
  /** Defaults to `confirmed`. */
  status?: CalendarEventStatus;
}

/**
 * A named part of the day ("S1" from 08:00 to 10:00). A `timeline` by `slot`
 * draws a column per slot and leaves the time between slots out, and a drop on
 * it snaps to a slot's start. Time grids draw a line at each slot's start.
 *
 * @experimental
 */
export interface CalendarSlot {
  id: string;
  label: BlockText;
  /** A time of day, `HH:MM`. */
  start: string;
  /** A time of day, `HH:MM`, after `start`. */
  end: string;
}

/**
 * A group of resources, a folding header of a `resources` or `timeline` view
 * ("Liège store").
 *
 * @experimental
 */
export interface CalendarResourceGroup {
  id: string;
  label: BlockText;
  /** A dimmed line beside the label. Defaults to none. */
  description?: BlockText;
  /** The group starts folded. Defaults to `false`. */
  collapsed?: boolean;
}

/**
 * Who or what events are planned on: a person, a room, a vehicle. Resources
 * come from `resources.items`, from the response of `source.fetchUrl`, or from
 * both, and the response wins for an id that both declare.
 *
 * @experimental
 */
export interface CalendarResource {
  id: string;
  label: BlockText;
  /** A dimmed line under the label ("Manager · 38 h"). Defaults to none. */
  description?: BlockText;
  /** The id of its {@link CalendarResourceGroup}. Defaults to none. */
  group?: string;
  /** `false` makes its events read-only and refuses a drop on it, whatever the block allows. Defaults to `true`. */
  editable?: boolean;
}

/**
 * What `source.fetchUrl` answers. The block reads it with `from` and `to` (the
 * first and last day shown, `YYYY-MM-DD`), `view` (the id of the view), `tz`
 * (the zone it draws in), and with `q` and `quickFilter_<field>` when the
 * search and the quick filters are used.
 */
export interface CalendarData {
  events: CalendarEvent[];
  categories?: CalendarCategory[];
  /** @experimental */
  resources?: CalendarResource[];
  /** @experimental */
  resourceGroups?: CalendarResourceGroup[];
}

/** The kinds of the fields of the details form that hold a value typed or picked in the form. */
export const CALENDAR_VALUE_FIELD_KINDS = [
  "text",
  "longText",
  "boolean",
  "date",
  "datetime",
  "select",
  "richText",
] as const;

/** The kind of a field that holds a value. See {@link CALENDAR_VALUE_FIELD_KINDS}. */
export type CalendarValueFieldKind =
  (typeof CALENDAR_VALUE_FIELD_KINDS)[number];

/**
 * The kinds of the fields of the details form: the kinds that hold a value
 * and `relation`, which is experimental.
 */
export const CALENDAR_FIELD_KINDS = [
  ...CALENDAR_VALUE_FIELD_KINDS,
  "relation",
] as const;

/** The kind of a field of the details form. See {@link CALENDAR_FIELD_KINDS}. */
export type CalendarFieldKind = (typeof CALENDAR_FIELD_KINDS)[number];

/**
 * The event fields that the details form knows without being told.
 * `editing.fields` may list them to order or relabel them. Any other id is a
 * field of the `data` of the event. `resourceIds` is experimental.
 */
export const CALENDAR_BUILT_IN_FIELDS = [
  "title",
  "categoryId",
  "resourceIds",
  "allDay",
  "start",
  "end",
  "location",
  "description",
] as const;

/** A field that the details form knows without being told. See {@link CALENDAR_BUILT_IN_FIELDS}. */
export type CalendarBuiltInField = (typeof CALENDAR_BUILT_IN_FIELDS)[number];

/**
 * Where a `relation` field finds its records: a route read with
 * `?search=<text>` answering `{ results, total }`, and with `?ids=` for the
 * record already chosen.
 *
 * @experimental
 */
export interface CalendarRelation {
  searchUrl: string;
  /** The keys of a result that hold its label and its value. Default to `label` and `value`. */
  keyMapping?: { label?: string; value?: string };
}

/** What every field of the details form has. */
interface CalendarFieldBase {
  /** A built-in field ({@link CALENDAR_BUILT_IN_FIELDS}) or a key of the `data` of the event. */
  id: string;
  /** Defaults to the label of the built-in field, else to `id`. */
  label?: BlockText;
  /** The form cannot be saved while the field is empty. Defaults to `false`. */
  required?: boolean;
  placeholder?: BlockText;
}

/** A field that holds a value typed or picked in the form. */
export interface CalendarValueField extends CalendarFieldBase {
  /** Defaults to the kind of the built-in field, else to `text`. A built-in `start`, `end`, `allDay`, `resourceIds` or `categoryId` takes only the kind of its value. */
  kind?: CalendarValueFieldKind;
  /** The choices of a `select` field. */
  options?: CalendarFieldOption[];
}

/**
 * A field that picks a record of another source. The event keeps the id of
 * the record in `data[<field id>]`, so the id of the field is not a built-in
 * field.
 *
 * @experimental
 */
export interface CalendarRelationField extends CalendarFieldBase {
  kind: "relation";
  relation: CalendarRelation;
}

/** A field of the details form. */
export type CalendarField = CalendarValueField | CalendarRelationField;

/**
 * Booking mode: a link to the page that carries `param` in its query asks
 * `url` for a slot to book, and the calendar opens the form of a new event on it.
 *
 * @experimental
 */
export interface CalendarPropose {
  /** A key of the page's query (`plan` for `?plan=next`). The calendar removes it once it reads the proposal. */
  param: string;
  /** Read with `param` and its value, and `tz` (the zone the calendar draws in), answering an {@link CalendarProposal}. */
  url: string;
}

/**
 * What `propose.url` answers: the new event the form opens with. A route with
 * nothing to propose answers a 404 with its message, which the calendar shows.
 *
 * @experimental
 */
export interface CalendarProposal {
  /** A timed ISO instant. */
  start: string;
  /** A timed ISO instant after `start`. */
  end: string;
  title?: string;
  categoryId?: string;
  resourceIds?: string[];
  /** The values of the `editing.fields` option the form starts with. */
  data?: CalendarEventData;
  /** Shown once the form opens (a toast). */
  message?: BlockText;
}

/** What a change does to the calendar. */
export const CALENDAR_CHANGE_KINDS = [
  "create",
  "update",
  "move",
  "resize",
  "delete",
] as const;

/** What a change does to the calendar. See {@link CALENDAR_CHANGE_KINDS}. */
export type CalendarChangeKind = (typeof CALENDAR_CHANGE_KINDS)[number];

/**
 * The fields a change sets on an event. An absent field is kept, and `null`
 * clears it. Under `data`, a key set to `null` is cleared.
 */
export interface CalendarEventPatch {
  title?: string;
  start?: string;
  end?: string | null;
  allDay?: boolean;
  categoryId?: string | null;
  /**
   * The resources it is planned on. `[]` plans it on none.
   *
   * @experimental
   */
  resourceIds?: string[];
  location?: string | null;
  description?: string | null;
  data?: CalendarEventData;
}

/**
 * Which part of a recurring event a change applies to.
 *
 * @experimental
 */
export type CalendarRecurringScope = "occurrence" | "series";

/**
 * One change, by its `kind`. `create` adds an event, and `tempId` names it
 * until the route answers. `previous` holds the fields as they were before the
 * change: the route compares it with what it stores under
 * `saving.conflicts: "detect"`, and Undo sends it back.
 */
export interface CalendarChange {
  kind: CalendarChangeKind;
  /** The id of the event that the change edits. Absent on `create`. */
  id?: string;
  tempId?: string;
  patch?: CalendarEventPatch;
  previous?: CalendarEventPatch;
  /**
   * On an occurrence of a recurring event: the day of the occurrence's start.
   *
   * @experimental
   */
  occurrence?: string;
  /** @experimental */
  scope?: CalendarRecurringScope;
  /** The `revision` of the event as the user saw it when they made the change. */
  revision?: string;
}

/**
 * What the block posts to `source.saveUrl`, on the shared block save protocol.
 * `force` means that the user accepted the `confirm` question of the route.
 * `overwrite` means that the user chose Overwrite on a conflict.
 */
export interface CalendarSaveRequest extends BlockSaveRequest<CalendarChange> {
  /** The first day shown, `YYYY-MM-DD`. */
  from: string;
  /** The last day shown, `YYYY-MM-DD`. */
  to: string;
  /** The id of the view shown. */
  view: string;
}

/** An event that the route wrote, with the `tempId` of the change that created it. */
export interface CalendarSavedEvent extends CalendarEvent {
  tempId?: string;
}

/**
 * What `source.saveUrl` answers, on the shared block save protocol. A change
 * that is neither refused nor in conflict counts as written.
 */
export interface CalendarSaveResponse extends BlockSaveResponse<CalendarEvent> {
  /** The events that the route wrote. They replace the events of the same ids. */
  events?: CalendarSavedEvent[];
  /** The ids of the events that are gone, deleted or removed by the change. */
  removed?: string[];
  /**
   * The data changed beyond the changes sent, as when another user edits an
   * event. The block reads its range again. Defaults to `false`.
   */
  refresh?: boolean;
}
