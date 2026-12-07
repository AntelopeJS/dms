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
