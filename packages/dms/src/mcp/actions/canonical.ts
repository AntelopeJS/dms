import type { JsonValue } from "@antelopejs/interface-dms/json";
import { JsonObjectSchema } from "../json";

function sortKeys(_key: string, inner: JsonValue): JsonValue {
  if (Array.isArray(inner)) return inner;
  const object = JsonObjectSchema.safeParse(inner);
  if (!object.success) return inner;
  return Object.fromEntries(
    Object.entries(object.data).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    ),
  );
}

/** The JSON text of a value with every object's keys sorted: two inputs differing only in key order give the same text. */
export function canonicalJson(value: JsonValue): string {
  return JSON.stringify(value, sortKeys);
}
