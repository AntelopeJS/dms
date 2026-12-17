import { DESIGN_PRESETS } from "@antelopejs/dms-design";
import type {
  ColorMode,
  DesignJson,
  DesignTokenFile,
  DesignUpdate,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { LOGO_SLOTS } from "./design-logo-files";

const MAX_ACTION_LENGTH = 200;

/** The `preset` that starts a design system from the DMS default, with no differences. */
export const DMS_DEFAULT_PRESET = "dms-default";

/** What an update's `preset` names: the DMS default, or a preset @antelopejs/dms-design ships. */
export const PRESET_IDS = [DMS_DEFAULT_PRESET, ...DESIGN_PRESETS] as const;

export const COLOR_MODES: readonly ColorMode[] = ["light", "dark"];

export const jsonValue: z.ZodType<DesignJson> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValue),
    z.record(z.string(), jsonValue),
  ]),
);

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
  preset: z.enum(PRESET_IDS).optional(),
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

export function designUpdateIssues(update: DesignUpdate): ValidationIssue[] {
  const parsed = designUpdateSchema.safeParse(update);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => ({
    pointer: pointerOf(issue.path),
    message: issue.message,
  }));
}
