import { z } from "zod";

/** A value `JSON.parse` can answer. */
export type Json = string | number | boolean | null | Json[] | JsonObject;

/** A JSON object, keyed by property name. */
export interface JsonObject {
  [key: string]: Json;
}

/** How deep {@link isPlainJson} reads before it leaves a value to the schemas: past any spec, which nests 100 levels at most, and short of a cycle. */
const PLAIN_DEPTH = 256;

/** Whether `value` is an object made by `JSON.parse` or a literal, with no symbol key: the schemas below read its string keys alone. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.getOwnPropertySymbols(value).length === 0
  );
}

/**
 * Whether `value` is JSON that the schemas below answer as an equal value: no
 * number past a double's range, no hole, no object other than a plain one, no
 * `__proto__` key, which they drop, and no deeper than {@link PLAIN_DEPTH},
 * which leaves a cycle to them. False leaves the value to them.
 */
export function isPlainJson(value: unknown): value is Json {
  return isPlainUnder(value, PLAIN_DEPTH);
}

function isPlainUnder(value: unknown, depth: number): value is Json {
  switch (typeof value) {
    case "string":
    case "boolean":
      return true;
    case "number":
      return Number.isFinite(value);
    case "object":
      return value === null || (depth > 0 && isPlainNode(value, depth - 1));
    default:
      return false;
  }
}

function isPlainNode(value: unknown, depth: number): value is Json {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!isPlainUnder(value[index], depth)) return false;
    }
    return true;
  }
  return (
    isPlainRecord(value) &&
    Object.keys(value).every(
      (key) => key !== "__proto__" && isPlainUnder(value[key], depth),
    )
  );
}

/** A copy of `value` as the schemas below answer it: new arrays and objects, each key in its place, and an object reached twice copied twice. */
function copyJson(value: Json): Json {
  if (Array.isArray(value)) return value.map(copyJson);
  if (!isJsonObject(value)) return value;
  const copy: JsonObject = {};
  for (const key of Object.keys(value)) {
    const item = value[key];
    if (item !== undefined) copy[key] = copyJson(item);
  }
  return copy;
}

/** The parse contexts in which a value was left to the schemas: their parse runs them alone to its end, so it answers as they do. */
const leftToZod = new WeakSet<object>();

/**
 * Runs `schema` on a plain JSON value as one copy, which answers what its
 * parse answers in a fraction of the time and memory: a 12 MB spec holds
 * hundreds of thousands of values. Any other value, and the rest of its
 * parse, goes through `schema` itself, so a refusal keeps its issues.
 */
function copyingPlainJson<Schema extends z.ZodType>(
  schema: Schema,
  isPlain: (value: unknown) => value is Json,
): Schema {
  const internals = schema._zod;
  const decode = internals.run.bind(internals);
  internals.run = (payload, context) => {
    if (!leftToZod.has(context)) {
      if (isPlain(payload.value)) {
        payload.value = copyJson(payload.value);
        return payload;
      }
      leftToZod.add(context);
    }
    return decode(payload, context);
  };
  return schema;
}

/** Decodes any JSON value into {@link Json}. */
export const jsonSchema: z.ZodType<Json> = copyingPlainJson(
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(z.lazy(() => jsonSchema)),
    z.record(
      z.string(),
      z.lazy(() => jsonSchema),
    ),
  ]),
  isPlainJson,
);

/** Decodes a JSON object. */
export const jsonObjectSchema: z.ZodType<JsonObject> = copyingPlainJson(
  z.record(z.string(), jsonSchema),
  (value): value is JsonObject => isPlainRecord(value) && isPlainJson(value),
);

const jsonRoundTrip = z.transform((value) =>
  jsonObjectSchema.parse(JSON.parse(JSON.stringify(value))),
);

/** Serializes `value` through JSON and validates it as a {@link JsonObject}. */
export function toJsonObject(value: unknown): JsonObject {
  return jsonRoundTrip.parse(value);
}

/** Whether `value` is a JSON object: neither an array nor a scalar. */
export function isJsonObject(value: Json | undefined): value is JsonObject {
  return value instanceof Object && !Array.isArray(value);
}

export { jsonPointer } from "../utils/json-pointer";

/** The segments of an RFC 6901 pointer, unescaped: none for the root. */
export function pointerSegments(pointer: string): string[] {
  return pointer
    .split("/")
    .slice(1)
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"));
}
