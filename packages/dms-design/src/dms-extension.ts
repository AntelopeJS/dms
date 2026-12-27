import { z } from "zod";
import type { Role } from "./axes";
import { PALETTE_STEPS } from "./palette";

export const DMS_EXTENSION = "com.antelopejs.dms";

const STYLESHEET_PACKAGES = ["tailwindcss", "@nuxt/ui"] as const;

/** A package whose own stylesheet declares variables that the DMS default also holds as tokens. */
export type StylesheetPackage = (typeof STYLESHEET_PACKAGES)[number];

export const dmsExtensionSchema = z.strictObject({
  public: z.boolean().optional(),
  declaredBy: z.enum(STYLESHEET_PACKAGES).optional(),
});

export interface DmsMetadata {
  readonly public: boolean;
  readonly declaredBy: StylesheetPackage | undefined;
}

/** The palette name of a role in `theme.json`: lowercase letters, digits and `-`, starting with a letter. */
export const paletteNameSchema = z
  .string()
  .regex(
    /^[a-z][\da-z-]*$/u,
    "a palette name holds lowercase letters, digits and - and starts with a letter",
  );

const seedColor = z
  .string()
  .regex(
    /^#(?:[\da-f]{3}|[\da-f]{6})$/iu,
    "must be a hex color: #rgb or #rrggbb",
  );

const shadeColor = z
  .string()
  .regex(/^#[\da-f]{6}$/iu, "must be a hex color: #rrggbb");

const shadesSchema = z.partialRecord(z.enum(PALETTE_STEPS), shadeColor);

const nonEmptyShades = shadesSchema.refine(
  (shades) => Object.keys(shades).length > 0,
  "must hold at least one shade",
);

const colorSeed = z.strictObject({
  color: seedColor,
  shades: shadesSchema.optional(),
});

const paletteSeed = z.strictObject({
  palette: paletteNameSchema,
  shades: nonEmptyShades,
});

/**
 * The seed of one color role, editor metadata the compile ignores: either
 * `{ color, shades? }`, the hex as typed, from which the role's palette was
 * generated, or `{ palette, shades }`, a copy of the named palette with
 * hand-edited `shades`. A `neutral` copied from the DMS default names
 * `dms-default`.
 */
const roleSeedSchema = z.union([colorSeed, paletteSeed]);

/**
 * What the envelope's `$extensions` holds under {@link DMS_EXTENSION}: the
 * `seeds` of the color roles. The compile ignores it.
 */
export const dmsEnvelopeExtensionSchema = z.strictObject({
  seeds: z
    .strictObject({
      primary: roleSeedSchema.optional(),
      secondary: roleSeedSchema.optional(),
      success: roleSeedSchema.optional(),
      info: roleSeedSchema.optional(),
      warning: roleSeedSchema.optional(),
      error: roleSeedSchema.optional(),
      neutral: roleSeedSchema.optional(),
    } satisfies Record<Role, z.ZodType>)
    .optional(),
});
