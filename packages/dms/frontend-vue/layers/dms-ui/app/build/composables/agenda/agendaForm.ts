import {
  isBoolean,
  isNumber,
  isObject,
  isString,
} from "#dms-core/app/utils/type-check";

import type { JsonValue } from "#dms-core/app/types/json";
import type { BlockText } from "#dms-core/app/types/composed-text";
import {
  AGENDA_BUILT_IN_FIELDS,
  type AgendaBuiltInField,
  type AgendaCalendar,
  type AgendaEventData,
  type AgendaField,
  type AgendaFieldKind,
  type AgendaFieldOption,
} from "../../../types/full-agenda.generated";
import type { AgendaEventPatch } from "../../../types/full-agenda-save.generated";
import type { AgendaOccurrence, AgendaPlacement } from "./agendaModel";
import {
  addDays,
  isDayKey,
  zonedDayKey,
  zonedEpoch,
  zonedIso,
  zonedMinutes,
} from "./agendaTime";

/** A value of the form: what a field holds, `undefined` before it is set. */
export type AgendaFormValue = JsonValue | undefined;

/** What the form holds, by field id. `start` / `end` and `datetime` fields hold an {@link AgendaMoment}. */
export interface AgendaFormValues {
  [field: string]: AgendaFormValue;
}

/** The value of one field, `undefined` when the form holds none. */
export const formValue = (
  values: AgendaFormValues | AgendaEventData,
  id: string,
): AgendaFormValue => (Object.hasOwn(values, id) ? values[id] : undefined);

/** A field's value as text: a number or a flag written out, anything else empty. */
export const formText = (value: AgendaFormValue): string =>
  isString(value) || isNumber(value) || isBoolean(value) ? String(value) : "";

/** A day and a time of day of the agenda's zone, as the date picker and the time input hold them. `minutes: null`: the time is empty. */
export type AgendaMoment = { day: string; minutes: number | null };

/** The moment an instant falls on in a zone. */
export const momentOf = (epoch: number, timeZone: string): AgendaMoment => ({
  day: zonedDayKey(epoch, timeZone),
  minutes: zonedMinutes(epoch, timeZone),
});

/** The moment a form value holds; `undefined` for a value that is none. */
export function readMoment(value: AgendaFormValue): AgendaMoment | undefined {
  if (value === null || !isObject(value) || Array.isArray(value))
    return undefined;
  const { day, minutes } = value;
  if (!isString(day)) return undefined;
  return { day, minutes: isNumber(minutes) ? minutes : null };
}

/** The instant of a moment in a zone; `null` while its day or its time is empty. */
export function momentEpoch(
  moment: AgendaMoment | undefined,
  timeZone: string,
): number | null {
  if (!moment || !isDayKey(moment.day) || moment.minutes === null) return null;
  return zonedEpoch(moment.day, moment.minutes, timeZone);
}

const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const WALL_CLOCK = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/;
const MINUTES_PER_HOUR = 60;

/** The moment a stored datetime stands for: an instant in the agenda's zone, a value without an offset as it is written. */
function momentOfStored(
  value: AgendaFormValue,
  timeZone: string,
): AgendaMoment | undefined {
  if (!isString(value) || !value) return undefined;
  if (HAS_OFFSET.test(value)) {
    const epoch = Date.parse(value);
    return Number.isNaN(epoch) ? undefined : momentOf(epoch, timeZone);
  }
  const clock = WALL_CLOCK.exec(value);
  if (clock) {
    const [, day = "", hours = "0", minutes = "0"] = clock;
    return {
      day,
      minutes: Number(hours) * MINUTES_PER_HOUR + Number(minutes),
    };
  }
  return isDayKey(value) ? { day: value, minutes: null } : undefined;
}

/** What the form refuses, by field id: `$`-prefixed i18n keys. */
export type AgendaFormErrors = Record<string, string>;

/** The refusal of one field, `undefined` when the form holds none. */
export const formError = (
  errors: AgendaFormErrors,
  id: string,
): string | undefined => (Object.hasOwn(errors, id) ? errors[id] : undefined);

/** A field of the form with its defaults applied. */
export interface AgendaFormField {
  id: string;
  /** Set on the fields the agenda knows (title, start...); the others live in `data`. */
  builtIn?: AgendaBuiltInField;
  kind: AgendaFieldKind;
  label: BlockText;
  options: AgendaFieldOption[];
  required: boolean;
  placeholder?: BlockText;
}

/** What the fields are built from. */
export interface AgendaFormSources {
  fields?: AgendaField[];
  calendars: AgendaCalendar[];
}

/** What a new event starts with besides its placement. */
export interface AgendaFormDefaults {
  calendarId?: string;
}

/** How a built-in field is edited when `fields` does not say. */
interface BuiltInDefault {
  kind: AgendaFieldKind;
  required: boolean;
}

const BUILT_IN_DEFAULTS: Record<AgendaBuiltInField, BuiltInDefault> = {
  title: { kind: "text", required: true },
  calendarId: { kind: "select", required: false },
  allDay: { kind: "boolean", required: false },
  start: { kind: "datetime", required: true },
  end: { kind: "datetime", required: true },
  location: { kind: "text", required: false },
  description: { kind: "longText", required: false },
};

const BUILT_IN_SET: ReadonlySet<string> = new Set(AGENDA_BUILT_IN_FIELDS);
const LABEL_KEY_PREFIX = "$dms.agenda.form.";
/** Times a timed event gets when an all-day one is switched to timed. */
const ALL_DAY_START_MINUTES = 9 * MINUTES_PER_HOUR;
const ALL_DAY_END_MINUTES = 10 * MINUTES_PER_HOUR;

export const AGENDA_FORM_ERRORS = {
  required: "$dms.agenda.form.required",
  invalidDate: "$dms.agenda.form.invalid_date",
  timeRequired: "$dms.agenda.form.time_required",
  endBeforeStart: "$dms.agenda.form.end_before_start",
} as const;

/** Whether an id names a field the agenda knows. */
export function isBuiltInField(id: string): id is AgendaBuiltInField {
  return BUILT_IN_SET.has(id);
}

/** The built-in fields an agenda edits without being told: the calendar only when it has some. */
function defaultBuiltIns(sources: AgendaFormSources): AgendaField[] {
  return AGENDA_BUILT_IN_FIELDS.filter(
    (id) => id !== "calendarId" || sources.calendars.length > 0,
  ).map((id) => ({ id }));
}

function builtInOptions(
  id: AgendaBuiltInField,
  sources: AgendaFormSources,
): AgendaFieldOption[] {
  if (id !== "calendarId") return [];
  return sources.calendars.map((calendar) => ({
    value: calendar.id,
    label: calendar.label,
    icon: calendar.icon,
  }));
}

function resolveField(
  field: AgendaField,
  sources: AgendaFormSources,
): AgendaFormField {
  const builtIn = isBuiltInField(field.id) ? field.id : undefined;
  const defaults = builtIn ? BUILT_IN_DEFAULTS[builtIn] : undefined;
  return {
    id: field.id,
    builtIn,
    kind: field.kind ?? defaults?.kind ?? "text",
    label:
      field.label ?? (builtIn ? `${LABEL_KEY_PREFIX}${builtIn}` : field.id),
    options: field.options ?? (builtIn ? builtInOptions(builtIn, sources) : []),
    required: field.required ?? defaults?.required ?? false,
    placeholder: field.placeholder,
  };
}

/**
 * The fields of the form: the `fields` listed, in their order (a built-in
 * field left out is not in the form), else the built-in ones.
 */
export function resolveFormFields(
  sources: AgendaFormSources,
): AgendaFormField[] {
  const listed = sources.fields?.length ? sources.fields : undefined;
  return (listed ?? defaultBuiltIns(sources)).map((field) =>
    resolveField(field, sources),
  );
}

function isEmptyValue(value: AgendaFormValue): boolean {
  if (value === undefined || value === null) return true;
  if (isString(value)) return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  const moment = readMoment(value);
  return moment !== undefined && !isDayKey(moment.day);
}

/**
 * The fields the details show an event with: those holding a value, so an
 * empty note or an unused field does not draw an empty row.
 */
export function fieldsWithValues<Field extends Pick<AgendaFormField, "id">>(
  fields: readonly Field[],
  values: AgendaFormValues,
): Field[] {
  return fields.filter((field) => !isEmptyValue(formValue(values, field.id)));
}

function customValues(
  fields: AgendaFormField[],
  data: AgendaEventData | undefined,
  timeZone: string,
): AgendaFormValues {
  const values: AgendaFormValues = {};
  for (const field of fields) {
    if (field.builtIn) continue;
    const stored = data ? formValue(data, field.id) : undefined;
    values[field.id] =
      field.kind === "datetime" ? momentOfStored(stored, timeZone) : stored;
  }
  return values;
}

/** The values the form opens with on an occurrence. */
export function valuesFromOccurrence(
  occurrence: AgendaOccurrence,
  fields: AgendaFormField[],
  timeZone: string,
): AgendaFormValues {
  const { event } = occurrence;
  const moments = occurrence.allDay
    ? {
        start: { day: occurrence.startDay, minutes: ALL_DAY_START_MINUTES },
        end: { day: occurrence.endDay, minutes: ALL_DAY_END_MINUTES },
      }
    : {
        start: momentOf(occurrence.start, timeZone),
        end: momentOf(occurrence.end, timeZone),
      };
  return {
    ...customValues(fields, event.data, timeZone),
    title: event.title,
    calendarId: event.calendarId ?? occurrence.calendar?.id,
    allDay: occurrence.allDay,
    ...moments,
    location: event.location,
    description: event.description,
  };
}

/** The values the form of a new event opens with on a placement. */
export function valuesFromPlacement(
  placement: AgendaPlacement,
  fields: AgendaFormField[],
  timeZone: string,
  defaults: AgendaFormDefaults = {},
): AgendaFormValues {
  const moments = placement.allDay
    ? {
        start: {
          day: zonedDayKey(placement.start, timeZone),
          minutes: ALL_DAY_START_MINUTES,
        },
        end: {
          day: zonedDayKey(placement.end - 1, timeZone),
          minutes: ALL_DAY_END_MINUTES,
        },
      }
    : {
        start: momentOf(placement.start, timeZone),
        end: momentOf(placement.end, timeZone),
      };
  return {
    ...customValues(fields, undefined, timeZone),
    title: "",
    calendarId: defaults.calendarId,
    allDay: placement.allDay,
    ...moments,
  };
}

/** What a pick in the form needs to know of the event it edits. */
export interface AgendaPickContext {
  timeZone: string;
  /** The length the form last showed, in ms: kept across a start that does not read. */
  length?: number;
}

/** The length in ms between the form's start and end when both read and the end is later; `undefined` otherwise. */
export function lengthOfForm(
  values: AgendaFormValues,
  timeZone: string,
): number | undefined {
  if (values.allDay) return undefined;
  const start = momentEpoch(readMoment(values.start), timeZone);
  const end = momentEpoch(readMoment(values.end), timeZone);
  return start !== null && end !== null && end > start
    ? end - start
    : undefined;
}

/**
 * The values once `field` is set to `value`. A new start of a timed event
 * moves its end along, keeping its length, so the end the form shows is the
 * end it saves.
 */
export function valuesAfterPick(
  field: Pick<AgendaFormField, "id">,
  value: AgendaFormValue,
  values: AgendaFormValues,
  { timeZone, length: remembered }: AgendaPickContext,
): AgendaFormValues {
  const next = { ...values, [field.id]: value };
  if (values.allDay || field.id !== "start") return next;
  const length = lengthOfForm(values, timeZone) ?? remembered;
  const after = momentEpoch(readMoment(next.start), timeZone);
  if (length === undefined || after === null) return next;
  return { ...next, end: momentOf(after + length, timeZone) };
}

/** The last day an all-day event covers: a timed end at midnight ends the day before. */
function allDayEnd(start: AgendaMoment, end: AgendaMoment): string {
  return end.minutes === 0 && end.day > start.day
    ? addDays(end.day, -1)
    : end.day;
}

/** What a moment lacks: a real day, and a time unless the field shows its day only. */
function momentError(
  moment: AgendaMoment,
  isTimed: boolean,
): string | undefined {
  if (!isDayKey(moment.day)) return AGENDA_FORM_ERRORS.invalidDate;
  return isTimed && moment.minutes === null
    ? AGENDA_FORM_ERRORS.timeRequired
    : undefined;
}

/**
 * The moments the form checks, by field id: the start and the end (which show
 * a day only on an all-day event), and every other `datetime` field once its
 * day or its time is filled (an empty one is left to the `required` check).
 */
function checkedMoments(
  fields: AgendaFormField[],
  values: AgendaFormValues,
): Array<[id: string, moment: AgendaMoment | undefined, isTimed: boolean]> {
  const isTimedEvent = !values.allDay;
  const custom = fields
    .filter((field) => !field.builtIn && field.kind === "datetime")
    .map((field): [string, AgendaMoment | undefined, boolean] => {
      const moment = readMoment(formValue(values, field.id));
      const isFilled = moment && (moment.day !== "" || moment.minutes !== null);
      return [field.id, isFilled ? moment : undefined, true];
    });
  return [
    ["start", readMoment(values.start), isTimedEvent],
    ["end", readMoment(values.end), isTimedEvent],
    ...custom,
  ];
}

function momentErrors(
  fields: AgendaFormField[],
  values: AgendaFormValues,
  timeZone: string,
) {
  const errors: AgendaFormErrors = {};
  for (const [id, moment, isTimed] of checkedMoments(fields, values)) {
    const error = moment && momentError(moment, isTimed);
    if (error) errors[id] = error;
  }
  const start = readMoment(values.start);
  const end = readMoment(values.end);
  if (!start || !end || errors.start || errors.end) return errors;
  const isBefore = values.allDay
    ? allDayEnd(start, end) < start.day
    : (momentEpoch(end, timeZone) ?? 0) <= (momentEpoch(start, timeZone) ?? 0);
  if (isBefore) errors.end = AGENDA_FORM_ERRORS.endBeforeStart;
  return errors;
}

/** What the form refuses: a required field left empty, an end not after the start. */
export function validateForm(
  fields: AgendaFormField[],
  values: AgendaFormValues,
  timeZone: string,
): AgendaFormErrors {
  const errors: AgendaFormErrors = momentErrors(fields, values, timeZone);
  for (const field of fields) {
    if (!field.required || formError(errors, field.id)) continue;
    if (isEmptyValue(formValue(values, field.id)))
      errors[field.id] = AGENDA_FORM_ERRORS.required;
  }
  return errors;
}

function momentPatch(
  values: AgendaFormValues,
  timeZone: string,
): Pick<AgendaEventPatch, "start" | "end" | "allDay"> {
  const start = readMoment(values.start);
  const end = readMoment(values.end);
  if (!start || !end) return {};
  if (values.allDay)
    return { allDay: true, start: start.day, end: allDayEnd(start, end) };
  const first = momentEpoch(start, timeZone);
  const last = momentEpoch(end, timeZone);
  return {
    allDay: false,
    start: first === null ? undefined : zonedIso(first, timeZone),
    end: last === null ? undefined : zonedIso(last, timeZone),
  };
}

const textOrNull = (value: AgendaFormValue): string | null =>
  isEmptyValue(value) ? null : formText(value).trim();

/** The built-in fields a patch takes straight from the values. */
const PLAIN_PATCHES: Partial<
  Record<
    AgendaBuiltInField,
    (value: AgendaFormValue) => Partial<AgendaEventPatch>
  >
> = {
  title: (value) => ({ title: formText(value).trim() }),
  calendarId: (value) => ({ calendarId: textOrNull(value) }),
  location: (value) => ({ location: textOrNull(value) }),
  description: (value) => ({ description: textOrNull(value) }),
};

/** What a `data` key stores for a field's value: a datetime as an instant, an empty value as `null`. */
function storedValue(
  field: AgendaFormField,
  value: AgendaFormValue,
  timeZone: string,
): JsonValue {
  if (isEmptyValue(value)) return null;
  if (field.kind !== "datetime") return value ?? null;
  const epoch = momentEpoch(readMoment(value), timeZone);
  return epoch === null ? null : zonedIso(epoch, timeZone);
}

/**
 * Every field the form sets, as a patch: the fields shown, the times in the
 * agenda's zone (ISO instants, or days for an all-day event), the custom
 * fields under `data`.
 */
export function buildPatch(
  fields: AgendaFormField[],
  values: AgendaFormValues,
  timeZone: string,
): AgendaEventPatch {
  let patch: AgendaEventPatch = {};
  const data: AgendaEventData = {};
  let hasMoments = false;
  for (const field of fields) {
    const value = formValue(values, field.id);
    if (!field.builtIn) {
      data[field.id] = storedValue(field, value, timeZone);
      continue;
    }
    const plain = PLAIN_PATCHES[field.builtIn];
    if (plain) patch = { ...patch, ...plain(value) };
    else hasMoments = true;
  }
  if (hasMoments) patch = { ...patch, ...momentPatch(values, timeZone) };
  if (Object.keys(data).length > 0) patch.data = data;
  return patch;
}

export * from "./agendaFormChanges";
