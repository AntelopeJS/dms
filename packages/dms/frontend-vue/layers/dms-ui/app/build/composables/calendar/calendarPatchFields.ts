import type { JsonValue } from "#dms-core/app/types/json";
import type { CalendarEventPatch } from "../../../types/calendar.generated";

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

/** Whether `key` can be cleared to `null` in a patch. */
export const isClearable = (key: CalendarPatchField): key is ClearableField =>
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

/** The value of a `data` or form key, `undefined` when the map does not hold it. */
export const dataValue = (
  data: Readonly<Record<string, CalendarPatchValue>>,
  key: string,
): CalendarPatchValue => (Object.hasOwn(data, key) ? data[key] : undefined);
