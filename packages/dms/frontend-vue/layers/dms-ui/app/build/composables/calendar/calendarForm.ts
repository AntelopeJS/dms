import { isBoolean, isNumber, isString } from "#dms-core/app/utils/type-check";

import type { JsonValue } from "#dms-core/app/types/json";
import type { BlockText } from "#dms-core/app/types/composed-text";
import {
  CALENDAR_BUILT_IN_FIELDS,
  type CalendarBuiltInField,
  type CalendarCategory,
  type CalendarEventData,
  type CalendarEventPatch,
  type CalendarField,
  type CalendarFieldOption,
  type CalendarRelation,
  type CalendarResource,
  type CalendarValueFieldKind,
} from "../../../types/calendar.generated";
import type { CalendarOccurrence, CalendarPlacement } from "./calendarModel";
import {
  momentEpoch,
  momentOf,
  momentOfStored,
  readMoment,
  type CalendarMoment,
} from "./calendarFormMoments";
import {
  addDays,
  daysBetween,
  isDayKey,
  zonedDayKey,
  zonedIso,
} from "./calendarTime";

/** A value of the form: what a field holds, `undefined` before it is set. */
export type CalendarFormValue = JsonValue | undefined;

/** What the form holds, by field id. `start` / `end` and `datetime` fields hold an {@link CalendarMoment}. */
export interface CalendarFormValues {
  [field: string]: CalendarFormValue;
}

/** The value of one field, `undefined` when the form holds none. */
export const formValue = (
  values: CalendarFormValues | CalendarEventData,
  id: string,
): CalendarFormValue => (Object.hasOwn(values, id) ? values[id] : undefined);

/** A field's value as text: a number or a flag written out, anything else empty. */
export const formText = (value: CalendarFormValue): string =>
  isString(value) || isNumber(value) || isBoolean(value) ? String(value) : "";

/** What the form refuses, by field id: `$`-prefixed i18n keys. */
export type CalendarFormErrors = Record<string, string>;

/** The refusal of one field, `undefined` when the form holds none. */
export const formError = (
  errors: CalendarFormErrors,
  id: string,
): string | undefined => (Object.hasOwn(errors, id) ? errors[id] : undefined);

interface CalendarFormFieldBase {
  id: string;
  label: BlockText;
  required: boolean;
  placeholder?: BlockText;
}

/** A field that holds a value typed or picked in the form, with its defaults applied. */
export interface CalendarFormValueField extends CalendarFormFieldBase {
  /** Set on the fields the calendar knows (title, start...); the others live in `data`. */
  builtIn?: CalendarBuiltInField;
  kind: CalendarValueFieldKind;
  options: CalendarFieldOption[];
  /** A `select` that holds a list of its options: the built-in `resourceIds`. */
  multiple?: boolean;
}

/** A field that picks a record of another source: its value is the id of the record, kept in `data`. */
export interface CalendarFormRelationField extends CalendarFormFieldBase {
  builtIn?: undefined;
  kind: "relation";
  relation: CalendarRelation;
}

/** A field of the form with its defaults applied. */
export type CalendarFormField =
  CalendarFormValueField | CalendarFormRelationField;

/** What the fields are built from. */
export interface CalendarFormSources {
  fields?: CalendarField[];
  categories: CalendarCategory[];
  resources: CalendarResource[];
}

/** What a new event starts with besides its placement. */
export interface CalendarFormDefaults {
  categoryId?: string;
  resourceIds?: string[];
  title?: string;
  /** The values of the custom fields. */
  data?: CalendarEventData;
}

interface BuiltInDefault {
  kind: CalendarValueFieldKind;
  required: boolean;
}

const BUILT_IN_DEFAULTS: Record<CalendarBuiltInField, BuiltInDefault> = {
  title: { kind: "text", required: true },
  categoryId: { kind: "select", required: false },
  resourceIds: { kind: "select", required: false },
  allDay: { kind: "boolean", required: false },
  start: { kind: "datetime", required: true },
  end: { kind: "datetime", required: true },
  location: { kind: "text", required: false },
  description: { kind: "longText", required: false },
};

const BUILT_IN_SET: ReadonlySet<string> = new Set(CALENDAR_BUILT_IN_FIELDS);
const LABEL_KEY_PREFIX = "$dms.calendar.form.";
const MINUTES_PER_HOUR = 60;
const ALL_DAY_START_MINUTES = 9 * MINUTES_PER_HOUR;
const ALL_DAY_END_MINUTES = 10 * MINUTES_PER_HOUR;

const CALENDAR_FORM_ERRORS = {
  required: "$dms.calendar.form.required",
  invalidDate: "$dms.calendar.form.invalid_date",
  timeRequired: "$dms.calendar.form.time_required",
  endBeforeStart: "$dms.calendar.form.end_before_start",
} as const;

/** Whether an id names a field the calendar knows. */
function isBuiltInField(id: string): id is CalendarBuiltInField {
  return BUILT_IN_SET.has(id);
}

function defaultBuiltIns(sources: CalendarFormSources): CalendarField[] {
  return CALENDAR_BUILT_IN_FIELDS.filter(
    (id) =>
      (id !== "categoryId" || sources.categories.length > 0) &&
      (id !== "resourceIds" || sources.resources.length > 0),
  ).map((id) => ({ id }));
}

function builtInOptions(
  id: CalendarBuiltInField,
  sources: CalendarFormSources,
): CalendarFieldOption[] {
  if (id === "resourceIds")
    return sources.resources.map((resource) => ({
      value: resource.id,
      label: resource.label,
    }));
  if (id !== "categoryId") return [];
  return sources.categories.map((category) => ({
    value: category.id,
    label: category.label,
    icon: category.icon,
  }));
}

function resolveField(
  field: CalendarField,
  sources: CalendarFormSources,
): CalendarFormField {
  if (field.kind === "relation")
    return {
      id: field.id,
      kind: "relation",
      label: field.label ?? field.id,
      required: field.required ?? false,
      placeholder: field.placeholder,
      relation: field.relation,
    };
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
    ...(builtIn === "resourceIds" && { multiple: true }),
  };
}

/**
 * The fields of the form: the `fields` listed, in their order (a built-in
 * field left out is not in the form), else the built-in ones.
 */
export function resolveFormFields(
  sources: CalendarFormSources,
): CalendarFormField[] {
  const listed = sources.fields?.length ? sources.fields : undefined;
  return (listed ?? defaultBuiltIns(sources)).map((field) =>
    resolveField(field, sources),
  );
}

function isEmptyValue(value: CalendarFormValue): boolean {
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
export function fieldsWithValues<Field extends Pick<CalendarFormField, "id">>(
  fields: readonly Field[],
  values: CalendarFormValues,
): Field[] {
  return fields.filter((field) => !isEmptyValue(formValue(values, field.id)));
}

function customValues(
  fields: CalendarFormField[],
  data: CalendarEventData | undefined,
  timeZone: string,
): CalendarFormValues {
  const values: CalendarFormValues = {};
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
  occurrence: CalendarOccurrence,
  fields: CalendarFormField[],
  timeZone: string,
): CalendarFormValues {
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
    categoryId: event.categoryId ?? occurrence.category?.id,
    resourceIds: event.resourceIds ?? [],
    allDay: occurrence.allDay,
    ...moments,
    location: event.location,
    description: event.description,
  };
}

/** The values the form of a new event opens with on a placement. */
export function valuesFromPlacement(
  placement: CalendarPlacement,
  fields: CalendarFormField[],
  timeZone: string,
  defaults: CalendarFormDefaults = {},
): CalendarFormValues {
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
    ...customValues(fields, defaults.data, timeZone),
    title: defaults.title ?? "",
    categoryId: defaults.categoryId,
    resourceIds: defaults.resourceIds ?? [],
    allDay: placement.allDay,
    ...moments,
  };
}

/** What a pick in the form needs to know of the event it edits. */
export interface CalendarPickContext {
  timeZone: string;
  /** The length the form last showed, in ms: kept across a start that does not read. */
  length?: number;
}

/** The length in ms between the form's start and end when both read and the end is later; `undefined` otherwise. */
export function lengthOfForm(
  values: CalendarFormValues,
  timeZone: string,
): number | undefined {
  if (values.allDay) return undefined;
  const start = momentEpoch(readMoment(values.start), timeZone);
  const end = momentEpoch(readMoment(values.end), timeZone);
  return start !== null && end !== null && end > start
    ? end - start
    : undefined;
}

function allDayEndAfterPick(
  values: CalendarFormValues,
  start: CalendarFormValue,
): CalendarFormValue {
  const from = readMoment(values.start);
  const to = readMoment(start);
  const end = readMoment(values.end);
  if (!from || !to || !end) return values.end;
  if (![from, to, end].every((moment) => isDayKey(moment.day)))
    return values.end;
  return { ...end, day: addDays(end.day, daysBetween(from.day, to.day)) };
}

/**
 * The end once the event is turned all-day, or timed again: an end at
 * midnight is the end of the day before, which is the last day an all-day
 * event shows and saves.
 */
function endAfterAllDayPick(
  values: CalendarFormValues,
  isAllDay: boolean,
): CalendarFormValue {
  const end = readMoment(values.end);
  if (!end || end.minutes !== 0 || !isDayKey(end.day)) return values.end;
  if (isAllDay === Boolean(values.allDay)) return values.end;
  if (!isAllDay) return { ...end, day: addDays(end.day, 1) };
  const startDay = readMoment(values.start)?.day ?? "";
  return end.day > startDay
    ? { ...end, day: addDays(end.day, -1) }
    : values.end;
}

/**
 * The values once `field` is set to `value`. A new start moves the end along,
 * keeping the event's length (its days when it is all-day), so the end the
 * form holds is the end it saves.
 */
export function valuesAfterPick(
  field: Pick<CalendarFormField, "id">,
  value: CalendarFormValue,
  values: CalendarFormValues,
  { timeZone, length: remembered }: CalendarPickContext,
): CalendarFormValues {
  const next = { ...values, [field.id]: value };
  if (field.id === "allDay")
    return { ...next, end: endAfterAllDayPick(values, Boolean(value)) };
  if (field.id !== "start") return next;
  if (values.allDay) return { ...next, end: allDayEndAfterPick(values, value) };
  const length = lengthOfForm(values, timeZone) ?? remembered;
  const after = momentEpoch(readMoment(next.start), timeZone);
  if (length === undefined || after === null) return next;
  return { ...next, end: momentOf(after + length, timeZone) };
}

function momentError(
  moment: CalendarMoment,
  isTimed: boolean,
): string | undefined {
  if (!isDayKey(moment.day)) return CALENDAR_FORM_ERRORS.invalidDate;
  return isTimed && moment.minutes === null
    ? CALENDAR_FORM_ERRORS.timeRequired
    : undefined;
}

function checkedMoments(
  fields: CalendarFormField[],
  values: CalendarFormValues,
): Array<[id: string, moment: CalendarMoment | undefined, isTimed: boolean]> {
  const isTimedEvent = !values.allDay;
  const custom = fields
    .filter((field) => !field.builtIn && field.kind === "datetime")
    .map((field): [string, CalendarMoment | undefined, boolean] => {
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

/** The times a form holds, as a text two forms showing the same times share. */
const timesOf = ({ allDay, start, end }: CalendarFormValues): string =>
  JSON.stringify([Boolean(allDay), readMoment(start), readMoment(end)]);

function momentErrors(
  fields: CalendarFormField[],
  values: CalendarFormValues,
  timeZone: string,
  opened: CalendarFormValues | undefined,
) {
  const errors: CalendarFormErrors = {};
  for (const [id, moment, isTimed] of checkedMoments(fields, values)) {
    const error = moment && momentError(moment, isTimed);
    if (error) errors[id] = error;
  }
  const start = readMoment(values.start);
  const end = readMoment(values.end);
  if (!start || !end || errors.start || errors.end) return errors;
  if (opened && timesOf(opened) === timesOf(values)) return errors;
  const isBefore = values.allDay
    ? end.day < start.day
    : (momentEpoch(end, timeZone) ?? 0) <= (momentEpoch(start, timeZone) ?? 0);
  if (isBefore) errors.end = CALENDAR_FORM_ERRORS.endBeforeStart;
  return errors;
}

/**
 * What the form refuses: a required field left empty, an end not after the
 * start. The times of an event that are still those of `opened`, the values
 * its form opened with, are not saved again, so their order is not checked.
 */
export function validateForm(
  fields: CalendarFormField[],
  values: CalendarFormValues,
  timeZone: string,
  opened?: CalendarFormValues,
): CalendarFormErrors {
  const errors = momentErrors(fields, values, timeZone, opened);
  for (const field of fields) {
    if (!field.required || formError(errors, field.id)) continue;
    if (isEmptyValue(formValue(values, field.id)))
      errors[field.id] = CALENDAR_FORM_ERRORS.required;
  }
  return errors;
}

function momentPatch(
  values: CalendarFormValues,
  timeZone: string,
): Pick<CalendarEventPatch, "start" | "end" | "allDay"> {
  const start = readMoment(values.start);
  const end = readMoment(values.end);
  if (!start || !end) return {};
  if (values.allDay) return { allDay: true, start: start.day, end: end.day };
  const first = momentEpoch(start, timeZone);
  const last = momentEpoch(end, timeZone);
  return {
    allDay: false,
    start: first === null ? undefined : zonedIso(first, timeZone),
    end: last === null ? undefined : zonedIso(last, timeZone),
  };
}

const textOrNull = (value: CalendarFormValue): string | null =>
  isEmptyValue(value) ? null : formText(value).trim();

const idList = (value: CalendarFormValue): string[] =>
  Array.isArray(value) ? value.filter(isString) : [];

const PLAIN_PATCHES: Partial<
  Record<
    CalendarBuiltInField,
    (value: CalendarFormValue) => Partial<CalendarEventPatch>
  >
> = {
  title: (value) => ({ title: formText(value).trim() }),
  categoryId: (value) => ({ categoryId: textOrNull(value) }),
  resourceIds: (value) => ({ resourceIds: idList(value) }),
  location: (value) => ({ location: textOrNull(value) }),
  description: (value) => ({ description: textOrNull(value) }),
};

function storedValue(
  field: CalendarFormField,
  value: CalendarFormValue,
  timeZone: string,
): JsonValue {
  if (isEmptyValue(value)) return null;
  if (field.kind !== "datetime") return value ?? null;
  const epoch = momentEpoch(readMoment(value), timeZone);
  return epoch === null ? null : zonedIso(epoch, timeZone);
}

/**
 * Every field the form sets, as a patch: the fields shown, the times in the
 * calendar's zone (ISO instants, or days for an all-day event), the custom
 * fields under `data`.
 */
export function buildPatch(
  fields: CalendarFormField[],
  values: CalendarFormValues,
  timeZone: string,
): CalendarEventPatch {
  let patch: CalendarEventPatch = {};
  const data: CalendarEventData = {};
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

export * from "./calendarFormChanges";
export * from "./calendarFormMoments";
