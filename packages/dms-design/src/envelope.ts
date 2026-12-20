import { z } from "zod";
import {
  AXES,
  type AxisContext,
  INPUT_ROLE,
  INPUT_ROLE_RULE,
  ROLES,
  type Role,
} from "./axes";
import { componentsSchema } from "./components-schema";
import {
  DMS_EXTENSION,
  dmsEnvelopeExtensionSchema,
  paletteNameSchema as palette,
} from "./dms-extension";
import { resolvePath } from "./relative-path";

/** The file that makes a directory a design system: the envelope around the DTCG tokens. */
export const THEME_FILE = "theme.json";

/** The longest vision a design system may hold, in characters: the agent context carries it whole. */
export const VISION_MAX_LENGTH = 2000;

const RASTER_IMAGE = /\.(?:png|jpe?g)$/iu;

const relativePath = z.string().transform((path, context) => {
  const resolved = resolvePath(THEME_FILE, path);
  if (resolved === undefined) {
    context.addIssue({
      code: "custom",
      message:
        "must be a plain relative path that stays inside the design directory: no percent-encoding, no control character",
    });
    return z.NEVER;
  }
  return resolved;
});

const brandPath = relativePath.refine(
  (path) => path.startsWith("brand/"),
  "a logo lives in brand/, the only folder of the design directory the dashboard serves",
);

const emailPath = brandPath.refine(
  (path) => RASTER_IMAGE.test(path),
  "an e-mail logo must be a PNG or a JPEG: mail clients refuse SVG",
);

const lightAndDark = z.strictObject({
  light: brandPath,
  dark: brandPath.optional(),
});

/** A color mode a design system supports: `light` or `dark`. */
export type ColorMode = AxisContext<"theme">;

const colorModes = z
  .array(z.enum(AXES.theme))
  .min(1, "must list at least one color mode")
  .refine(
    (modes) => new Set(modes).size === modes.length,
    "must list each color mode once",
  );

const oneLine = z.string().regex(/^[^\n\r]+$/u, "must be one non-empty line");

export const envelopeSchema = z.strictObject({
  $schema: z.string().optional(),
  brand: z
    .strictObject({
      name: oneLine.optional(),
      logo: z
        .strictObject({
          alt: oneLine.optional(),
          default: lightAndDark.optional(),
          collapsed: lightAndDark.optional(),
          favicon: lightAndDark.optional(),
          email: z
            .strictObject({ light: emailPath, dark: emailPath.optional() })
            .optional(),
        })
        .optional(),
    })
    .optional(),
  vision: relativePath.optional(),
  resolver: relativePath.optional(),
  colorModes: colorModes.optional(),
  roles: z
    .strictObject({
      primary: palette.optional(),
      secondary: palette.optional(),
      success: palette.optional(),
      info: palette.optional(),
      warning: palette.optional(),
      error: palette.optional(),
      neutral: palette.optional(),
    } satisfies Record<Role, z.ZodType>)
    .optional(),
  inputRoles: z
    .record(z.string().regex(INPUT_ROLE, INPUT_ROLE_RULE), z.enum(ROLES))
    .optional(),
  components: componentsSchema.optional(),
  $extensions: z
    .object({ [DMS_EXTENSION]: dmsEnvelopeExtensionSchema.optional() })
    .catchall(z.json())
    .optional(),
});

/**
 * A parsed `theme.json`: the brand (name and logos in `brand/`), the vision
 * file, the DTCG resolver document, the color modes the system supports
 * (`colorModes`: `["light"]`, `["dark"]` or both, both when absent), the
 * palette of each color role and the role each DMS input role follows, and the
 * settings of the atoms it tunes.
 * Paths are relative to the design directory.
 */
export type DesignEnvelope = z.output<typeof envelopeSchema>;
