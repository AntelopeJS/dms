/** A JSON scalar: string, number, boolean or null. */
export type JsonPrimitive = string | number | boolean | null;

/** Any value that round-trips through `JSON.stringify` and `JSON.parse`. */
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };
