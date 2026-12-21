import type { useWatch } from "#dms-core/app/composables/watch/useWatch";
import { isBoolean, isNumber, isString } from "#dms-core/app/utils/type-check";
import type {
  FormData,
  FormFieldValue,
} from "../../../composables/form/types/value";
import { isPlainObject } from "../unsaved-changes/formValue";

type StateValue = ReturnType<typeof useWatch>["state"]["value"][string];

export function isFormFieldValue(value: unknown): value is FormFieldValue {
  if (value === null || isString(value) || isNumber(value)) return true;
  if (isBoolean(value) || value instanceof Date) return true;
  if (Array.isArray(value)) return value.every(isFormFieldValue);
  return (
    isPlainObject(value) &&
    Object.values(value).every(
      (entry) => entry === undefined || isFormFieldValue(entry),
    )
  );
}

function parseClonedValue(json: string): FormFieldValue {
  const parsed: unknown = JSON.parse(json);
  if (!isFormFieldValue(parsed)) {
    throw new TypeError("A JSON clone is not a form field value");
  }
  return parsed;
}

export function cloneFormValue(value: StateValue): FormFieldValue | undefined {
  if (value === undefined) return undefined;
  return parseClonedValue(JSON.stringify(value));
}

/** The record a form loaded, cloned by value; what is not a plain record clones to none. */
export function cloneRecordValues(record: FormData): FormData {
  const cloned = parseClonedValue(JSON.stringify(record));
  if (!isPlainObject(cloned)) return {};
  const values: FormData = {};
  for (const [key, value] of Object.entries(cloned)) {
    if (value !== undefined) values[key] = value;
  }
  return values;
}
