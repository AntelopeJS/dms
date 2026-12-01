/** A value `JSON.parse` returns. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | JsonObject;

/** A JSON object. */
export interface JsonObject {
  readonly [key: string]: JsonValue;
}

/** Whether `value` is JSON data, nested values included, with finite numbers only. */
export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null) return true;
  switch (typeof value) {
    case "boolean":
    case "string":
      return true;
    case "number":
      return Number.isFinite(value);
    case "object":
      return Array.isArray(value)
        ? value.every(isJsonValue)
        : Object.values(value).every(isJsonValue);
    default:
      return false;
  }
}

/** Whether a JSON value is an object, not an array or a scalar. */
export function isJsonObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether a JSON value is a string. */
export function isString(value: JsonValue | undefined): value is string {
  return typeof value === "string";
}

/** The own property `key` of a JSON object, or undefined when it has none. */
export function property(
  object: JsonObject,
  key: string,
): JsonValue | undefined {
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

/** The JSON data of `text`, or the reason it is not JSON. */
export function parseJson(text: string): JsonValue | Error {
  try {
    const parsed: unknown = JSON.parse(text);
    return isJsonValue(parsed)
      ? parsed
      : new Error("holds a number JSON cannot represent");
  } catch (error) {
    return error instanceof Error ? error : new Error("is not JSON");
  }
}
