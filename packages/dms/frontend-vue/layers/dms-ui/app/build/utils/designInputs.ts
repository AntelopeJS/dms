import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isObject, isString } from "../../../../dms-core/app/utils/type-check";

/** `value` with each text written `$key` replaced by what `translate` answers for the key, in objects and lists too. */
export function resolveSampleTexts(
  value: JsonValue,
  translate: (key: string) => string,
): JsonValue {
  if (isString(value)) return value.startsWith("$") ? translate(value) : value;
  if (Array.isArray(value))
    return value.map((entry) => resolveSampleTexts(entry, translate));
  if (value !== null && isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        resolveSampleTexts(entry, translate),
      ]),
    );
  }
  return value;
}

/** `options` with each text written `$key` resolved, as {@link resolveSampleTexts} does. */
export function resolveSampleOptions(
  options: Readonly<Record<string, JsonValue>>,
  translate: (key: string) => string,
): Record<string, JsonValue> {
  return Object.fromEntries(
    Object.entries(options).map(([key, entry]) => [
      key,
      resolveSampleTexts(entry, translate),
    ]),
  );
}
