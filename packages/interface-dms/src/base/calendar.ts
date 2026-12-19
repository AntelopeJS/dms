/**
 * The Calendar block: its factory, its builder, the options it receives, and
 * the events, categories and views it draws, with what it posts to its save
 * route and reads back. What a module's routes call to read a request is in
 * `calendar-route`.
 *
 * Time model. A timed event's `start` and `end` are ISO instants
 * ("2026-07-01T09:00:00+02:00", "2026-07-01T07:00:00Z"); the calendar draws
 * them in the reader's time zone (their regional preference), or in the
 * block's `time.zone` when set (a store's schedule shown in the store's time).
 * An all-day event's `start` and `end` are days ("2026-10-26"), and its `end`
 * is the LAST day it covers, inclusive: a leave from Monday 26 to Saturday 31
 * is `{ start: "2026-10-26", end: "2026-10-31", allDay: true }`. A timed
 * event's `end` is exclusive (a 09:00–10:00 meeting ends at 10:00).
 * Times of day in the options ("07:00", "18:30") are wall-clock times in the
 * zone the calendar draws in.
 *
 * Items tagged `@experimental` may change in any minor release.
 *
 * The dashboard's layer keeps a copy of the types of this module.
 *
 * @packageDocumentation
 */
import { Action, ComponentBuilder } from "../component";
import { declareEmbeddedBlocks } from "../page/internal/embedded-blocks";
import type { PermissionGate } from "../permission-gate";
import type {
  BlockConflictMode,
  BlockSaveMode,
  BlockSaveRequest,
  BlockSaveResponse,
} from "./block-save";
import { RegisterBlockType } from "./block-registry";
import { CALENDAR_SAMPLE } from "./internal/calendar-sample";
import { buildCalendarSchema } from "./internal/calendar-schema";
import {
  serializeCalendarActions,
  serveCalendarActions,
} from "./internal/calendar-serve";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";
import {
  BLOCK_EDIT_ACTION,
  withholdNestedSaveUrlWithoutEdit,
} from "./internal/save-grant";
import type { FieldCondition } from "./form-types";
import type {
  ActionTarget,
  ActionTargetSerialized,
} from "./types/action-target";
import type { BlockText } from "./types/composed-text";
import type { JsonValue } from "./types/json";
import type { Tone } from "./types/tone";
import type { BaseComponentProps } from "./types";
import { targetBlock } from "./types/internal/action-target";

/** The values of an event's fields, by field. */
export interface CalendarEventData {
  [field: string]: JsonValue;
}

/**
 * What a view draws. `day`, `week` and `days` draw a time grid with a column
 * per day, and `days` spans `days` days, 3 by default. `month` draws six
 * weeks of day cells with the events as chips, and a day that holds more than
 * three events shows "+N more". `list` lists the events of `days` days, 30
 * by default, under their day. `resources` draws a time grid with a column per
 * resource, and per resource and day when it spans `days` days, 1 by
 * default. `timeline` draws a row per resource with time running left to
 * right, over `days` days, 7 by default, in columns of its `scale`. `year`
 * draws the calendar year of the day shown, a row per month and a cell per
 * day of the month, and its previous and next buttons move by a year.
 *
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
   * The zone the series keeps its wall clock and its days in (IANA): a 09:00
   * standup stays at 09:00 there across clock changes, and `weekdays`,
   * `until`, `exceptions` and an occurrence's day are days of that zone.
   * Defaults to the block's `time.zone`, else the reader's — set it whenever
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
   *
   * @experimental
   */
  resourceIds?: string[];
  /** @experimental */
  recurrence?: CalendarRecurrence;
  /**
   * The version of the event that the route drew. The block sends it back with
   * each change of the event (`CalendarChange.revision`), so the route decides
   * the change on what the user saw.
   */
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
   * Draws the event dimmed, as a finished task or a follow-up shown for
   * information. Defaults to `false`.
   *
   * @experimental
   */
  muted?: boolean;
  /** Defaults to `confirmed`. */
  status?: CalendarEventStatus;
}

/**
 * A named part of the day ("S1" from 08:00 to 10:00, a "Morning" shift). A
 * `timeline` by `slot` draws a column per slot of each day shown and leaves
 * the time between slots out, so an event that outlasts the day's last slot
 * runs on into the next day's first slots. A drop on it snaps to a slot's
 * start. Time grids draw a line at each slot's start.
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
 * Who or what events are planned on: a person, a room, a vehicle. A column of
 * a `resources` view, a row of a `timeline`. Resources come from the
 * `resources.items` option, from the response of `source.fetchUrl`, or from
 * both. The response wins for an id that both declare.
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
 * (see {@link CALENDAR_VALUE_FIELD_KINDS}) and `relation`, which picks a record
 * of another source and is experimental.
 */
export const CALENDAR_FIELD_KINDS = [
  ...CALENDAR_VALUE_FIELD_KINDS,
  "relation",
] as const;

/** The kind of a field of the details form. See {@link CALENDAR_FIELD_KINDS}. */
export type CalendarFieldKind = (typeof CALENDAR_FIELD_KINDS)[number];

/**
 * The event fields that the details form knows without being told.
 * `editing.fields` may list them to order or relabel them, and the form leaves
 * out the ones it does not list. Any other id is a field of the `data` of the
 * event. `resourceIds` is experimental.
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
 * Where a `relation` field finds its records: a relation picker's route, read
 * with `?search=<text>` answering `{ results, total }`, and with `?ids=` for
 * the record already chosen.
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
  /** Defaults to the kind of the built-in field, else to `text`. A built-in `start`, `end`, `allDay`, `resourceIds` or `categoryId` takes only the kind of its value: `datetime`, `datetime`, `boolean`, `select`, `select`. */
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
 * nothing to propose answers an error with its message (a 404), which the
 * calendar shows.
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
 * The fields a change sets on an event. An absent field is kept. `null` clears
 * the field, for a place emptied in the form or for an `end` that the event
 * did not have, which Undo puts back. Under `data`, a key set to `null` is
 * cleared.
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
 * until the route answers. `update` saves the details form. `move` and
 * `resize` follow a drag. `delete` removes an event. `previous` holds the
 * fields as they were before the change. The route compares it with what it
 * stores under `saving.conflicts: "detect"`, and Undo sends it back.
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
 * What `source.saveUrl` answers, on the shared block save protocol. `errors`
 * hold the refusals, `conflicts` hold the stored event (`current`) of each
 * change that moved meanwhile, and `confirm` holds a question that the route
 * asks before it writes. A change that is neither refused nor in conflict
 * counts as written.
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

/** Where the calendar reads its events and writes its changes. */
export interface CalendarSource {
  /** Where events are read from, answering {@link CalendarData}. Takes `{{params.X}}` and `{{query.X}}`. */
  fetchUrl?: string;
  /** Where changes are written, receiving a {@link CalendarSaveRequest}. Without it, the calendar cannot be edited. */
  saveUrl?: string;
  /** Reads `fetchUrl` again on each event of these topics. */
  realtimeTopic?: string | string[];
}

/** The time the calendar draws: its zone, its week and its working hours. */
export interface CalendarTime {
  /** An IANA zone (`Europe/Brussels`). Defaults to the zone of the reader. */
  zone?: string;
  /** 0 Sunday, 1 Monday, 6 Saturday. Defaults to the regional preference of the reader. */
  weekStartsOn?: 0 | 1 | 6;
  /** Days of the week left out of every view (0 Sunday … 6 Saturday): `[0, 6]` for a working week. Defaults to none. */
  hiddenDays?: number[];
  /** First hour of time grids. Defaults to `00:00`. */
  dayStart?: string;
  /** Last hour of time grids. Defaults to `24:00`. */
  dayEnd?: string;
  /** Shows week numbers in `month`, in `week` and in the mini calendar. Defaults to `false`. */
  weekNumbers?: boolean;
}

/** What creates an event: a click or a double click on an empty slot, or dragging over a range. */
export type CalendarCreateTrigger = "click" | "doubleClick" | "drag";

/**
 * Asks, or applies an edit of an occurrence to it alone or to its series.
 *
 * @experimental
 */
export type CalendarRecurringEdit = "ask" | "occurrence" | "series";

/** Where the details of an event open: a drawer on the right, a modal, or a popover on the event. */
export type CalendarDetailsContainer = "drawer" | "modal" | "popover";

/** How the calendar creates events. */
export interface CalendarCreate {
  /** Defaults to `click`. */
  trigger?: CalendarCreateTrigger;
  /** The label of the "New event" button of the toolbar. Defaults to "New event". */
  buttonLabel?: BlockText;
}

/** The details of an event: a drawer, a modal or a popover. */
export interface CalendarDetails {
  /** Defaults to `drawer`. In a narrow container, `popover` opens as a drawer. */
  container?: CalendarDetailsContainer;
  /** Opens the form at once on an editable event, in place of the read view with its Edit button. Defaults to `false`. */
  editDirectly?: boolean;
}

/** How events are created and edited from the calendar. */
export interface CalendarEditing {
  /** Creates events from the calendar. `true` for the defaults, `false` for none. Defaults to `true` when `source.saveUrl` is set. */
  create?: boolean | CalendarCreate;
  /** The fields of the details form. Defaults to the built-in fields. */
  fields?: CalendarField[];
  details?: CalendarDetails;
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
export interface CalendarCustomButtonSerialized {
  id: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
  target: ActionTargetSerialized;
}

/**
 * A filter of the toolbar over one field of the events: an event field
 * (`categoryId`, `location`) or a key of its `data`. The values picked are
 * sent to `source.fetchUrl` as `quickFilter_<field>`.
 */
export interface CalendarQuickFilter {
  field: string;
  label: BlockText;
  options: CalendarFieldOption[];
  /** The filter takes several choices at once. Defaults to `false`. */
  multiple?: boolean;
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
 * The sections of the sidebar. `resources` lists the resources by group, and
 * is experimental. A click on one hides or shows its column or row, and in a
 * view with `resourcesAtOnce` it picks the resources shown.
 */
export const CALENDAR_SIDEBAR_SECTIONS = [
  "miniCalendar",
  "categories",
  "resources",
  "upcoming",
] as const;

/** A section of the sidebar. See {@link CALENDAR_SIDEBAR_SECTIONS}. */
export type CalendarSidebarSection = (typeof CALENDAR_SIDEBAR_SECTIONS)[number];

/** A column beside the views, on the left or on the right. */
export interface CalendarSidebar {
  /** Defaults to `left`. */
  position?: "left" | "right";
  /** The sections shown, in the order listed. Defaults to `miniCalendar` and `categories`. */
  sections?: CalendarSidebarSection[];
}

/**
 * The resources events are planned on, for the `resources` and `timeline`
 * views.
 *
 * @experimental
 */
export interface CalendarResourcesOptions {
  /** The resources, in the order drawn. */
  items?: CalendarResource[];
  /** The groups that `CalendarResource.group` names, in the order drawn. */
  groups?: CalendarResourceGroup[];
  /** The named parts of the day of a `timeline` by `slot`. See {@link CalendarSlot}. */
  slots?: CalendarSlot[];
}

/**
 * What an edit of an occurrence of a recurring event applies to.
 *
 * @experimental
 */
export interface CalendarRecurrenceOptions {
  /** Defaults to `ask`. */
  edit?: CalendarRecurringEdit;
}

/**
 * When changes reach the save route, and what surrounds the save.
 *
 * @experimental
 */
export interface CalendarSaving {
  /** When changes reach the save route: at once (`immediate`, the default) or when the user saves (`staged`). */
  mode?: BlockSaveMode;
  /** In `staged` mode, lists the changes, what each replaces and what it writes, before they are written. Defaults to `false`. */
  review?: boolean;
  /** Seconds an Undo stays offered after a change is written. Defaults to 6. `0` offers none. */
  undoSeconds?: number;
  /** `detect`: each change carries what it replaces (`previous`), and the route answers a conflict when that moved meanwhile. Defaults to `overwrite`. */
  conflicts?: BlockConflictMode;
}

/** The options of the block as it receives them, with its action targets serialized. */
export interface CalendarPropsSerialized {
  title?: BlockText;
  description?: BlockText;
  source?: CalendarSource;
  /** Defaults to `["month", "week", "day", "list"]`. A string is a view of that type. */
  views?: (CalendarViewType | CalendarView)[];
  /** The id of a view. Defaults to the first view. */
  defaultView?: string;
  time?: CalendarTime;
  categories?: CalendarCategory[];
  editing?: CalendarEditing;
  eventActions?: CalendarEventActionSerialized[];
  customButtons?: CalendarCustomButtonSerialized[];
  quickFilters?: CalendarQuickFilter[];
  /** Adds a search over titles, subtitles, places and descriptions, sent as `q`. Defaults to `false`. */
  search?: boolean;
  /** Defaults to every part (see {@link CalendarToolbar}). `false` hides the toolbar. */
  toolbar?: false | CalendarToolbar;
  /** Defaults to the mini calendar and the categories. `false` hides the sidebar. */
  sidebar?: false | CalendarSidebar;
  /**
   * `fill` takes the height left to the calendar: the last block of a
   * `fillHeight` page, or a container with a height (a drawer, a modal body).
   * Any other value is a CSS length. Defaults to `fill` on a `fillHeight`
   * page, and to `44rem` elsewhere.
   */
  height?: string;
  /** @experimental */
  resources?: CalendarResourcesOptions;
  /** @experimental */
  recurrence?: CalendarRecurrenceOptions;
  /** @experimental */
  saving?: CalendarSaving;
  /**
   * Opens the form of a new event on a slot that `propose.url` answers, when
   * the page's query carries `propose.param`. Defaults to none.
   *
   * @experimental
   */
  propose?: CalendarPropose;
}

const CALENDAR_COMPONENT_NAME = "dms-calendar-block";
const DEFAULT_ICON = "i-ph-calendar-dots";

/**
 * An action on an event, as a page declares it: its target is the target a
 * page writes.
 *
 * `permission` and `permissionId` gate it like a custom row action: a string
 * names one of the calendar's actions (e.g. `"edit"`), an `Action` any
 * component's, and `permissionId` is an absolute id that wins over
 * `permission`. The action is stripped for a caller without it.
 *
 * It only hides the action: the route its target calls must check the
 * permission itself.
 */
export interface CalendarEventAction
  extends Omit<CalendarEventActionSerialized, "target">, PermissionGate {
  target: ActionTarget;
}

/**
 * A button of the toolbar, as a page declares it: its target is the target a
 * page writes.
 *
 * `permission` and `permissionId` gate it like a custom row action: a string
 * names one of the calendar's actions (e.g. `"edit"`), an `Action` any
 * component's, and `permissionId` is an absolute id that wins over
 * `permission`. The button is stripped for a caller without it.
 *
 * It only hides the button: the route its target calls must check the
 * permission itself.
 */
export interface CalendarCustomButton
  extends Omit<CalendarCustomButtonSerialized, "target">, PermissionGate {
  target: ActionTarget;
}

/** The options `Calendar` takes, as a page declares them: the targets of its actions are the targets a page writes. */
export interface CalendarProps
  extends
    BaseComponentProps,
    Omit<CalendarPropsSerialized, "eventActions" | "customButtons"> {
  eventActions?: CalendarEventAction[];
  customButtons?: CalendarCustomButton[];
}

/** The builder of a `Calendar`. */
export class CalendarBuilder extends ComponentBuilder<CalendarPropsSerialized> {
  /**
   * The action that lets a caller edit the calendar. A caller without it is
   * served no `source.saveUrl`, and the save route guards itself with it:
   * `@AuthUserWithPermission(MyPage.calendar.editAction)`.
   */
  readonly editAction = new Action(
    BLOCK_EDIT_ACTION,
    { title: "$dms.calendar.action_edit", icon: "i-ph-pencil-simple" },
    this,
  );

  constructor() {
    super(CALENDAR_COMPONENT_NAME);
    this._actions[BLOCK_EDIT_ACTION] = this.editAction;
  }
}

/**
 * A calendar of events by month, week, day, list or year, or per resource in
 * columns or on a timeline, moved and resized by dragging, with a sidebar
 * (mini calendar, legend, resources, upcoming events) and the
 * details of an event in a drawer, a modal or a popover. Each change is saved
 * at once through `source.saveUrl`, or kept until the user saves with
 * `saving.mode: "staged"`, with a review of the changes when `saving.review`
 * is on. Only a caller holding the block's `edit` action is served
 * `source.saveUrl`, and the save route guards itself with `editAction`. An
 * event action or custom button naming a `permission` is offered only to a
 * caller holding it. The calendar fills a full page, sits in a boxed page, in
 * a grid column or in a modal, and adapts to the width it is given. `options`
 * is optional so a page under construction may write the bare call
 * `Calendar()`.
 *
 * @example
 * ```typescript
 * Calendar({
 *   title: "Team calendar",
 *   source: { fetchUrl: "/api/team/events", saveUrl: "/api/team/save" },
 *   views: ["week", "month", "list"],
 *   categories: [{ id: "design", label: "Design", color: "info" }],
 * })
 * ```
 *
 * @docsApi
 */
export function Calendar(options?: CalendarProps): CalendarBuilder {
  const { eventActions, customButtons, ...rest } = options ?? {};
  const builder = new CalendarBuilder();
  declareEmbeddedBlocks(
    builder,
    [...(eventActions ?? []), ...(customButtons ?? [])].map((action) =>
      targetBlock(action.target),
    ),
  );
  return attachRealtimeTopicsHook(
    builder
      .options({
        ...rest,
        ...serializeCalendarActions({ eventActions, customButtons }),
      })
      .meta({ name: "Calendar", icon: DEFAULT_ICON })
      .blockFilter(withholdNestedSaveUrlWithoutEdit)
      .blockFilter((permissions, served, permissionId, context) =>
        serveCalendarActions(
          { eventActions, customButtons },
          served,
          permissions,
          permissionId,
          context,
        ),
      ),
    options?.source?.realtimeTopic,
  );
}

/** The options `Calendar` accepts. A key it does not know is refused. */
export const CalendarSchema = buildCalendarSchema({
  viewTypes: CALENDAR_VIEW_TYPES,
  timelineScales: CALENDAR_TIMELINE_SCALES,
  valueFieldKinds: CALENDAR_VALUE_FIELD_KINDS,
  builtInFields: CALENDAR_BUILT_IN_FIELDS,
  sidebarSections: CALENDAR_SIDEBAR_SECTIONS,
});

RegisterBlockType({
  type: "Calendar",
  componentName: CALENDAR_COMPONENT_NAME,
  schema: CalendarSchema,
  meta: {
    name: "Calendar",
    icon: DEFAULT_ICON,
    description:
      "A calendar by month, week, day, list, year, resource or timeline, edited by dragging and saved at once or on demand, with a sidebar and event details.",
    group: "data",
    level: "organism",
    madeOf: [
      "card",
      "segmented",
      "button",
      "badge",
      "input",
      "status",
      "table",
    ],
  },
  sample: CALENDAR_SAMPLE,
});
