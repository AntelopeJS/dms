/**
 * The details form of the Calendar block's contract: the kinds of its
 * fields, the fields it knows without being told, a `relation` field, and the
 * proposal of booking mode that opens it on a new event. `calendar-types`
 * re-exports them.
 *
 * This module imports types alone, so the dashboard's layer keeps a copy.
 *
 * Copied from interface-dms's `base/calendar-form.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { CalendarEventData, CalendarFieldOption } from "./calendar.generated";
import type { BlockText } from "#dms-core/app/types/composed-text";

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
 * of another source.
 */
export const CALENDAR_FIELD_KINDS = [
  ...CALENDAR_VALUE_FIELD_KINDS,
  "relation",
] as const;

/** The kind of a field of the details form. See {@link CALENDAR_FIELD_KINDS}. */
export type CalendarFieldKind = (typeof CALENDAR_FIELD_KINDS)[number];

/**
 * The event fields that the details form knows without being told. `fields`
 * may list them to order or relabel them, and the form leaves out the ones it
 * does not list. Any other id is a field of the `data` of the event.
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
 */
export interface CalendarProposal {
  /** A timed ISO instant. */
  start: string;
  /** A timed ISO instant after `start`. */
  end: string;
  title?: string;
  categoryId?: string;
  resourceIds?: string[];
  /** The values of the `fields` option the form starts with. */
  data?: CalendarEventData;
  /** Shown once the form opens (a toast). */
  message?: BlockText;
}
