/**
 * The details form of the FullAgenda block's contract: the kinds of its
 * fields, the fields it knows without being told, a `relation` field, and the
 * proposal of booking mode that opens it on a new event. `full-agenda-types`
 * re-exports them.
 *
 * This module imports types alone, so the dashboard's layer keeps a copy.
 *
 * Copied from interface-dms's `base/full-agenda-form.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { AgendaEventData, AgendaFieldOption } from "./full-agenda.generated";
import type { BlockText } from "#dms-core/app/types/composed-text";

/** The kinds of the fields of the details form that hold a value typed or picked in the form. */
export const AGENDA_VALUE_FIELD_KINDS = [
  "text",
  "longText",
  "boolean",
  "date",
  "datetime",
  "select",
  "richText",
] as const;

/** The kind of a field that holds a value. See {@link AGENDA_VALUE_FIELD_KINDS}. */
export type AgendaValueFieldKind = (typeof AGENDA_VALUE_FIELD_KINDS)[number];

/**
 * The kinds of the fields of the details form: the kinds that hold a value
 * (see {@link AGENDA_VALUE_FIELD_KINDS}) and `relation`, which picks a record
 * of another source.
 */
export const AGENDA_FIELD_KINDS = [
  ...AGENDA_VALUE_FIELD_KINDS,
  "relation",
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

/**
 * The built-in fields that hold a moment (a day and a time): only the
 * `datetime` input reads one, so they take no other kind.
 */
export const AGENDA_MOMENT_FIELDS = ["start", "end"] as const;

/** A built-in field that holds a moment. See {@link AGENDA_MOMENT_FIELDS}. */
export type AgendaMomentField = (typeof AGENDA_MOMENT_FIELDS)[number];

/**
 * Where a `relation` field finds its records: a relation picker's route, read
 * with `?search=<text>` answering `{ results, total }`, and with `?ids=` for
 * the record already chosen.
 */
export interface AgendaRelation {
  searchUrl: string;
  /** The keys of a result that hold its label and its value. Default to `label` and `value`. */
  keyMapping?: { label?: string; value?: string };
}

/** What every field of the details form has. */
interface AgendaFieldBase {
  /** A built-in field ({@link AGENDA_BUILT_IN_FIELDS}) or a key of the `data` of the event. */
  id: string;
  /** Defaults to the label of the built-in field, else to `id`. */
  label?: BlockText;
  /** The form cannot be saved while the field is empty. Defaults to `false`. */
  required?: boolean;
  placeholder?: BlockText;
}

/** A field that holds a value typed or picked in the form. */
export interface AgendaValueField extends AgendaFieldBase {
  /**
   * Defaults to the kind of the built-in field, else to `text`. The built-in
   * `start` and `end` ({@link AGENDA_MOMENT_FIELDS}) take `datetime` only: the
   * block's options refuse another kind.
   */
  kind?: AgendaValueFieldKind;
  /** The choices of a `select` field. */
  options?: AgendaFieldOption[];
}

/**
 * A field that picks a record of another source. The event keeps the id of
 * the record in `data[<field id>]`, so the id of the field is not a built-in
 * field.
 */
export interface AgendaRelationField extends AgendaFieldBase {
  kind: "relation";
  relation: AgendaRelation;
}

/** A field of the details form. */
export type AgendaField = AgendaValueField | AgendaRelationField;

/**
 * Booking mode: a link to the page that carries `param` in its query asks
 * `url` for a slot to book, and the agenda opens the form of a new event on it.
 */
export interface AgendaPropose {
  /** A key of the page's query (`plan` for `?plan=next`). The agenda removes it once it reads the proposal. */
  param: string;
  /** Read with `param` and its value, and `tz` (the zone the agenda draws in), answering an {@link AgendaProposal}. */
  url: string;
}

/**
 * What `propose.url` answers: the new event the form opens with. A route with
 * nothing to propose answers an error with its message (a 404), which the
 * agenda shows.
 */
export interface AgendaProposal {
  /** A timed ISO instant. */
  start: string;
  /** A timed ISO instant after `start`. */
  end: string;
  title?: string;
  calendarId?: string;
  resourceIds?: string[];
  /** The values of the `fields` option the form starts with. */
  data?: AgendaEventData;
  /** Shown once the form opens (a toast). */
  message?: BlockText;
}
