import { z } from "zod";
import type { JsonValue } from "./json";

const json = z.custom<JsonValue>();
const sources = z.array(json);
const metadata = {
  description: z.string().optional(),
  $extensions: z.record(z.string(), json).optional(),
};
export const setSchema = z.strictObject({ ...metadata, sources });
export const modifierSchema = z.strictObject({
  ...metadata,
  default: z.string().optional(),
  contexts: z.record(z.string(), sources),
});

export const resolverSchema = z.strictObject({
  $schema: z.string().optional(),
  $defs: json.optional(),
  $extensions: z.record(z.string(), json).optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  version: z.literal("2025.10"),
  sets: z.record(z.string(), setSchema).optional(),
  modifiers: z.record(z.string(), modifierSchema).optional(),
  resolutionOrder: z.array(json),
});
