import type { JsonValue } from "#dms-core/app/types/json";
import type { CalendarEventData } from "../../../types/calendar.generated";
import type { CalendarEventPatch } from "../../../types/calendar-save.generated";

/** A value a patch holds, `undefined` when it does not set it. */
export type CalendarPatchValue = JsonValue | undefined;

/** A field of an event a change sets, besides its `data`. */
export type CalendarPatchField = Exclude<keyof CalendarEventPatch, "data">;

type ClearableField = {
  [Key in CalendarPatchField]: null extends CalendarEventPatch[Key]
    ? Key
    : never;
}[CalendarPatchField];

/** Every field of an event a change sets, besides its `data`. */
export const PATCH_FIELDS: readonly CalendarPatchField[] = [
  "title",
  "start",
  "end",
  "allDay",
  "categoryId",
  "resourceIds",
  "location",
  "description",
];

const CLEARABLE_FIELDS: ReadonlySet<CalendarPatchField> =
  new Set<ClearableField>(["end", "categoryId", "location", "description"]);

const isClearable = (key: CalendarPatchField): key is ClearableField =>
  CLEARABLE_FIELDS.has(key);

/**
 * Sets `key` of `target` to its value in `source`, or clears it (`null`)
 * when `source` holds none and the field can be cleared.
 */
export function copyField<Key extends CalendarPatchField>(
  target: Pick<CalendarEventPatch, Key>,
  source: Pick<CalendarEventPatch, Key>,
  key: Key,
): void {
  const value = source[key];
  if (value !== undefined && value !== null) target[key] = value;
  else if (isClearable(key)) target[key] = null;
}

/** The value of a `data` key, `undefined` when the data does not hold it. */
export const dataValue = (
  data: CalendarEventData,
  key: string,
): CalendarPatchValue => (Object.hasOwn(data, key) ? data[key] : undefined);
