import type {
  ColorMode,
  DesignJson,
  DesignTokenFile,
  DesignUpdate,
  LogoSlot,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";

/** The longest action an update may name, in characters. */
export const MAX_ACTION_LENGTH = 200;

export const LOGO_SLOTS: readonly LogoSlot[] = [
  "default",
  "collapsed",
  "email",
  "favicon",
];

export const COLOR_MODES: readonly ColorMode[] = ["light", "dark"];

const jsonValue: z.ZodType<DesignJson> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValue),
    z.record(z.string(), jsonValue),
  ]),
);

/** A JSON object, as a design file holds one. */
export const jsonObjectSchema = z.record(z.string(), jsonValue);

const tokenPatches = z.strictObject({
  base: jsonObjectSchema.optional(),
  light: jsonObjectSchema.optional(),
  dark: jsonObjectSchema.optional(),
} satisfies Record<DesignTokenFile, z.ZodType>);

const designUpdateSchema = z.strictObject({
  action: z
    .string()
    .trim()
    .min(1, "name the user action the update carries out")
    .max(MAX_ACTION_LENGTH)
    .regex(/^[^\n\r]+$/u, "an action is one line"),
  theme: jsonObjectSchema.optional(),
  vision: z.string().nullable().optional(),
  tokens: tokenPatches.optional(),
  uploads: z
    .array(
      z.strictObject({
        slot: z.enum(LOGO_SLOTS),
        mode: z.enum(COLOR_MODES),
        contentType: z.string(),
        base64Content: z.string(),
      }),
    )
    .optional(),
  migrateThemeLayer: z.literal(true).optional(),
});

function pointerOf(path: readonly PropertyKey[]): string {
  return path.map((segment) => `/${String(segment)}`).join("");
}

/**
 * Issues where the update does not match {@link DesignUpdate}: one sent over
 * HTTP is arbitrary JSON, and a wrong type would otherwise fail deep in the
 * write as a server error.
 */
export function designUpdateIssues(update: DesignUpdate): ValidationIssue[] {
  const parsed = designUpdateSchema.safeParse(update);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => ({
    pointer: pointerOf(issue.path),
    message: issue.message,
  }));
}
