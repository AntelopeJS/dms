import { z } from "zod";

/** A value `JSON.parse` can answer. */
export type Json = string | number | boolean | null | Json[] | JsonObject;

/** A JSON object, keyed by property name. */
export interface JsonObject {
  [key: string]: Json;
}

/** Decodes any JSON value into {@link Json}. */
export const jsonSchema: z.ZodType<Json> = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.lazy(() => jsonSchema)),
  z.record(
    z.string(),
    z.lazy(() => jsonSchema),
  ),
]);

/** Decodes a JSON object. */
export const jsonObjectSchema: z.ZodType<JsonObject> = z.record(
  z.string(),
  jsonSchema,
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

/** RFC 6901: the root is the empty string, `~` and `/` are escaped. */
export function jsonPointer(path: readonly PropertyKey[]): string {
  return path
    .map(
      (segment) =>
        `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`,
    )
    .join("");
}

/** The segments of an RFC 6901 pointer, unescaped: none for the root. */
export function pointerSegments(pointer: string): string[] {
  return pointer
    .split("/")
    .slice(1)
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"));
}
