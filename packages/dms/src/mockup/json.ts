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

/** RFC 6901: the root is the empty string, `~` and `/` are escaped. */
export function jsonPointer(path: readonly PropertyKey[]): string {
  return path
    .map(
      (segment) =>
        `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`,
    )
    .join("");
}
