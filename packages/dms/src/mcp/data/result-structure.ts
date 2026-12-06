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

type ScalarType = Exclude<JsonType, "array" | "object">;

/** The JSON type of `value`. */
export function jsonTypeOf(value: JsonValue): JsonType {
  const found = JSON_TYPES.find(
    ([, schema]) => schema.safeParse(value).success,
  );
  return found === undefined ? "object" : found[0];
}

function isScalarType(type: JsonType): type is ScalarType {
  return type !== "array" && type !== "object";
}

const ItemsSchema = z.array(z.custom<JsonValue>());
const MembersSchema = z.record(z.string(), z.unknown());

/**
 * What a result's structure says and none of its values: a scalar's type, an
 * array's length and the types of its items, an object's key count. Never an
 * object's key, which a grouping takes from the rows.
 */
export type ResultStructure =
  | { type: ScalarType }
  | { type: "array"; length: number; itemTypes: JsonType[] }
  | { type: "object"; keyCount: number };

/** The {@link ResultStructure} of a result: its type and counts, with no value and no key of it. */
export function structureOf(value: JsonValue): ResultStructure {
  const type = jsonTypeOf(value);
  if (isScalarType(type)) return { type };
  const items = ItemsSchema.safeParse(value);
  if (items.success) {
    return {
      type: "array",
      length: items.data.length,
      itemTypes: [...new Set(items.data.map(jsonTypeOf))].sort(),
    };
  }
  return {
    type: "object",
    keyCount: Object.keys(MembersSchema.parse(value)).length,
  };
}
