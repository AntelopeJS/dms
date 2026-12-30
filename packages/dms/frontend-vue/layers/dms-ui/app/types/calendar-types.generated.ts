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

export * from "./calendar-views.generated";

/** The values of an event's fields, by field. */
export interface CalendarEventData {
  [field: string]: JsonValue;
}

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

/**
 * A category an event belongs to: its colour, and a line of the legend that
 * shows or hides its events. Categories come from the `categories` option, from
 * the response of `source.fetchUrl`, or from both. The response wins for an id
 * that both declare.
 */
export interface CalendarCategory {
  /** The value an event's `categoryId` holds. */
  id: string;
  /** Shown in the legend, and as a choice of the form's category field. */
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
  /** Fills the circle, behind the initials or a picture with transparency. Defaults to the colours of the dashboard's avatars. */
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
  /** `monthly` and `yearly` skip a month without the day of `start` (the 31st). */
  frequency: CalendarFrequency;
  /** Every `interval` days / weeks / months / years. Defaults to 1. */
  interval?: number;
  /** `weekly`: the days of the week it falls on (0 Sunday … 6 Saturday). Defaults to the start's. */
  weekdays?: number[];
  /** Last day it may fall on, inclusive. */
  until?: string;
  /** How many occurrences in all, the days of `exceptions` included. */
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
  /** Names the event in each change the block posts (`CalendarChange.id`). */
  id: string;
  title: string;
  /** An ISO instant, or a day (`2026-10-26`) for an all-day event. */
  start: string;
  /**
   * An ISO instant, or the last day an all-day event covers. Defaults to one
   * hour after `start` for a timed event, and to `start` for an all-day one.
   */
  end?: string;
  /**
   * Draws the event in the all-day row. Defaults to `true` when `start` is a
   * day (`2026-10-26`), else to `false`.
   */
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
  /**
   * Repeats the event. The route answers the series once, and the calendar
   * draws its occurrences.
   *
   * @experimental
   */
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
  /**
   * Shown in the details, in the tooltip, in `list` views, and in a time grid
   * when the event's block is tall enough.
   */
  location?: string;
  /** Plain text or HTML, shown in the details. */
  description?: string;
  /** The name of an icon drawn on the event. Defaults to none. */
  icon?: string;
  /** Replaces the colour of the category of the event. */
  color?: CalendarColor;
  /**
   * Drawn in a time grid only, when the event's block is tall enough.
   *
   * @experimental
   */
  avatar?: CalendarAvatar;
  /**
   * Shown in the details, and on the event when its block has the room.
   *
   * @experimental
   */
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
  /** Unique among the slots. No event names a slot by it. */
  id: string;
  /** Heads the column of the slot in a `timeline` by `slot`. */
  label: BlockText;
  /** A time of day, `HH:MM`. */
  start: string;
  /** A time of day, `HH:MM`, after `start`. */
  end: string;
}

/**
 * A group of resources ("Liège store"): a folding header of a `timeline` view,
 * and a heading in the `resources` section of the sidebar. A `resources` view
 * draws no group.
 *
 * @experimental
 */
export interface CalendarResourceGroup {
  /** The value a resource's `group` holds. */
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
  /** A value an event's `resourceIds` holds. */
  id: string;
  label: BlockText;
  /** A dimmed line under the label ("Manager · 38 h"). Defaults to none. */
  description?: BlockText;
  /**
   * The id of its {@link CalendarResourceGroup}. Resources without one, or
   * with one nobody declares, come before the groups.
   */
  group?: string;
  /**
   * `false` refuses to move, resize or delete its events and to drop one on
   * it, whatever the block allows. The details of its events still offer Edit.
   * Defaults to `true`.
   */
  editable?: boolean;
}

/**
 * What `source.fetchUrl` answers. The block reads it with `from` and `to` (the
 * first and last day shown, `YYYY-MM-DD`), `view` (the id of the view), `tz`
 * (the zone it draws in), and with `q` and `quickFilter_<field>` when the
 * search and the quick filters are used.
 */
export interface CalendarData {
  /** The events of the range. A recurring event is answered once, as its series. */
  events: CalendarEvent[];
  /**
   * Merged with the `categories` option. The response wins for an id that both
   * declare.
   */
  categories?: CalendarCategory[];
  /**
   * Merged with the `resources.items` option. The response wins for an id that
   * both declare.
   *
   * @experimental
   */
  resources?: CalendarResource[];
  /**
   * Merged with the `resources.groups` option. The response wins for an id that
   * both declare.
   *
   * @experimental
   */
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
  /** Takes `{{params.X}}` and `{{query.X}}`. */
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
  /**
   * The form cannot be saved while the field is empty. Defaults to `true` for
   * the built-in `title`, `start` and `end`, else to `false`.
   */
  required?: boolean;
  /** Shown while the field is empty. A `datetime` field draws none. */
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
 * nothing to propose answers a 404 whose body holds a sentence in `text`, which
 * the calendar shows. It reads `message` as a translation key.
 *
 * @experimental
 */
export interface CalendarProposal {
  /** A timed ISO instant. */
  start: string;
  /** A timed ISO instant after `start`. */
  end: string;
  /** Without it, the form opens with an empty title. */
  title?: string;
  /** Defaults to the first category shown. */
  categoryId?: string;
  /** Saved with the event even when the form has no `resourceIds` field. */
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
  /**
   * An ISO instant, or a day for an all-day event. The calendar sends `start`
   * and `end` together, even when one of them moved.
   */
  start?: string;
  /** An ISO instant, or the last day an all-day event covers. */
  end?: string | null;
  /** Sent with every `move` and `resize`. */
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
  /** The form sends all of the event's `data`, with the changed values in it. */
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
  /**
   * `update` comes from the details form, `move` and `resize` from a drag or
   * from Alt and the arrow keys.
   */
  kind: CalendarChangeKind;
  /**
   * The id of the event that the change edits, or of its series when the event
   * is an occurrence. Absent on `create`.
   */
  id?: string;
  /** Set on `create` only. The route answers it in {@link CalendarSavedEvent}. */
  tempId?: string;
  /** The fields the change sets. Absent on `delete`. */
  patch?: CalendarEventPatch;
  /** Absent on `create`. On `delete`, it holds every field a change can set. */
  previous?: CalendarEventPatch;
  /**
   * On an occurrence of a recurring event: the day of the occurrence's start.
   *
   * @experimental
   */
  occurrence?: string;
  /**
   * On an occurrence of a recurring event: the part the change applies to.
   * Absent reads as `occurrence`.
   *
   * @experimental
   */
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
  /**
   * Replaces the draft the calendar drew with this event. Without it, the
   * calendar reads its range again.
   */
  tempId?: string;
}

/**
 * What `source.saveUrl` answers, on the shared block save protocol. A change
 * that is neither refused nor in conflict counts as written.
 */
export interface CalendarSaveResponse extends BlockSaveResponse<CalendarEvent> {
  /**
   * The events that the route wrote, each once and in its last state: the
   * calendar draws an event answered twice two times. They replace the events
   * of the same ids.
   */
  events?: CalendarSavedEvent[];
  /** The ids of the events that are gone, deleted or removed by the change. */
  removed?: string[];
  /**
   * The data changed beyond the changes sent, as when another user edits an
   * event. The block reads its range again. Defaults to `false`.
   */
  refresh?: boolean;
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
