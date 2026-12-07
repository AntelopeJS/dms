import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";

/** The JSON types a value is told apart by, tried in order; anything else is an `object`. */
const JSON_TYPES = [
  ["null", z.null()],
  ["array", z.array(z.unknown())],
  ["string", z.string()],
  ["number", z.number()],
  ["boolean", z.boolean()],
] as const;

/** The JSON type of a value. */
export type JsonType = (typeof JSON_TYPES)[number][0] | "object";

/** The JSON type of `value`. */
export function jsonTypeOf(value: JsonValue): JsonType {
  const found = JSON_TYPES.find(
    ([, schema]) => schema.safeParse(value).success,
  );
  return found === undefined ? "object" : found[0];
}

const ItemsSchema = z.array(z.custom<JsonValue>());

/**
 * What a result's structure says and none of its values: its type, and the
 * types of an array's items. No count, which a script can take from a value,
 * and no key, which a grouping takes from the rows.
 */
export type ResultStructure =
  | { type: Exclude<JsonType, "array"> }
  | { type: "array"; itemTypes: JsonType[] };

/** The {@link ResultStructure} of a result: its type, with no value, key or count of it. */
export function structureOf(value: JsonValue): ResultStructure {
  const type = jsonTypeOf(value);
  if (type !== "array") return { type };
  return {
    type,
    itemTypes: [...new Set(ItemsSchema.parse(value).map(jsonTypeOf))].sort(),
  };
}
