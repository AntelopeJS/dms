import { PALETTE_STEPS, type Role, ROLES } from "@antelopejs/dms-design";
import type {
  DesignJson,
  DesignUpdate,
  MutationOpts,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import {
  componentsDescription,
  PRESET_LOOKS,
} from "../../../utils/design-context";
import { PRESET_IDS } from "./design-update";

const DESIGN_JSON: z.ZodType<DesignJson> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(DESIGN_JSON),
    z.record(z.string(), DESIGN_JSON),
  ]),
);

const DESIGN_OBJECT = z.record(z.string(), DESIGN_JSON);

const PALETTE = z.string().nullable().optional();

const LOGO_PATH = z.string().nullable().optional();

const LOGO_MODES = z
  .strictObject({ light: LOGO_PATH, dark: LOGO_PATH })
  .nullable()
  .optional();

const SEED_HEX = z
  .string()
  .regex(/^#(?:[\da-f]{3}|[\da-f]{6})$/iu)
  .nullable()
  .optional();

const ROLE_SEED = z
  .strictObject({
    color: SEED_HEX,
    palette: PALETTE,
    shades: z
      .partialRecord(
        z.enum(PALETTE_STEPS),
        z
          .string()
          .regex(/^#[\da-f]{6}$/iu)
          .nullable(),
      )
      .nullable()
      .optional(),
  })
  .nullable()
  .optional();

const SEEDS = z
  .strictObject({
    primary: ROLE_SEED,
    secondary: ROLE_SEED,
    success: ROLE_SEED,
    info: ROLE_SEED,
    warning: ROLE_SEED,
    error: ROLE_SEED,
    neutral: ROLE_SEED,
  } satisfies Record<Role, typeof ROLE_SEED>)
  .nullable()
  .optional()
  .describe(
    "What the editor made each role's palette from, editor metadata the compile ignores: `{ color }`, the hex as the person typed it, from which the palette was generated, or `{ palette, shades }`, a copy of the named palette, `dms-default` for a neutral copied from the DMS default; `shades` holds the steps edited by hand. `null` removes a role's seed.",
  );

const THEME_PATCH = z
  .strictObject({
    brand: z
      .strictObject({
        name: z.string().nullable().optional(),
        logo: z
          .strictObject({
            alt: z.string().nullable().optional(),
            default: LOGO_MODES,
            collapsed: LOGO_MODES,
            favicon: LOGO_MODES,
            email: LOGO_MODES,
          })
          .nullable()
          .optional()
          .describe(
            "The file of each slot in each mode, a file of the system's `brand/` such as `brand/logo.svg`; the `email` slot takes a PNG or a JPEG, and a dark file left out follows the light one. `null` gives a slot back to the DMS logo. Send new files as `uploads`.",
          ),
      })
      .nullable()
      .optional(),
    roles: z
      .strictObject({
        primary: PALETTE,
        secondary: PALETTE,
        success: PALETTE,
        info: PALETTE,
        warning: PALETTE,
        error: PALETTE,
        neutral: PALETTE,
      } satisfies Record<Role, typeof PALETTE>)
      .nullable()
      .optional()
      .describe(
        "The palette of each color role: a Tailwind palette (`violet`), or one the tokens declare (`brand` for `color.brand.50` to `color.brand.950`). `null` gives a role back to the DMS default.",
      ),
    colorModes: z
      .array(z.enum(["light", "dark"]))
      .nullable()
      .optional()
      .describe(
        'The color modes the design system supports: `["light"]`, `["dark"]` or both. A system with one mode renders in it whatever the person picks, and its resolver may leave out the other mode. `null` gives back both.',
      ),
    inputRoles: z
      .record(z.string(), z.enum(ROLES).nullable())
      .nullable()
      .optional()
      .describe(
        'The role each DMS input role follows, such as `{ "assistant": "secondary" }`; `null` gives it back to its default.',
      ),
    $extensions: z
      .strictObject({
        "com.antelopejs.dms": z
          .strictObject({ seeds: SEEDS })
          .nullable()
          .optional(),
      })
      .nullable()
      .optional(),
    components: DESIGN_OBJECT.nullable()
      .optional()
      .describe(componentsDescription()),
  })
  .optional()
  .describe("A merge patch over `document.theme`.");

const TOKEN_PATCH = DESIGN_OBJECT.optional();

const LOGO_UPLOAD = z.strictObject({
  slot: z.enum(["default", "collapsed", "email", "favicon"]),
  mode: z.enum(["light", "dark"]),
  contentType: z
    .string()
    .describe(
      "`image/svg+xml`, `image/png`, `image/jpeg`, `image/webp` or `image/x-icon`. The `email` slot takes `image/png` or `image/jpeg` only.",
    ),
  base64Content: z
    .string()
    .describe("The file's bytes in base64, up to 512 KiB decoded."),
});

function presetDescription(): string {
  const looks = Object.entries(PRESET_LOOKS).map(
    ([preset, look]) => `\`${preset}\`: ${look}`,
  );
  return `Where the update starts from, applied before \`theme\`, \`tokens\` and \`vision\`: \`dms-default\` (no differences from the DMS default), or a preset (${looks.join("; ")}). The system's theme and tokens become the preset's, its brand (name and logos) and vision stay, and the rest of the update applies over it. Start a whole look request from the closest preset, then change only what the person asked.`;
}

/** design_update's input: what the design_update tool and the mockup editor's design routes accept. */
export const DESIGN_UPDATE_INPUT = z.strictObject({
  action: z
    .string()
    .describe(
      "The user action this change carries out, in a few words, such as \"Use the client's violet for the buttons\". The backend log shows it, and the editor's history labels the change with it.",
    ),
  preset: z.enum(PRESET_IDS).optional().describe(presetDescription()),
  theme: THEME_PATCH,
  vision: z
    .string()
    .nullable()
    .optional()
    .describe(
      "The brand vision, in Markdown, at most 2,000 characters: what an agent reads before it designs. `null` removes it.",
    ),
  tokens: z
    .strictObject({
      base: TOKEN_PATCH,
      light: TOKEN_PATCH,
      dark: TOKEN_PATCH,
    })
    .optional()
    .describe("A merge patch over each file of `document.tokens`."),
  uploads: z
    .array(LOGO_UPLOAD)
    .optional()
    .describe(
      "Logo files sent with the change, each for one slot in one mode. Each is checked, written to the system's `brand/` under a name its content gives it, and set in `brand.logo` over what `theme` says; of two for one slot and mode, the last. An SVG is written sanitized, with an `svg_sanitized` warning when anything that runs or fetches was taken out.",
    ),
  expectedVersion: z
    .string()
    .optional()
    .describe("The `version` design_get answered."),
});

/** The update and the options `UpdateDesign` takes for a parsed design_update input. */
export function designUpdateArgs({
  expectedVersion,
  theme,
  ...update
}: z.infer<typeof DESIGN_UPDATE_INPUT>): [
  DesignUpdate,
  MutationOpts | undefined,
] {
  return [
    theme === undefined
      ? update
      : { ...update, theme: DESIGN_OBJECT.parse(theme) },
    expectedVersion === undefined ? undefined : { expectedVersion },
  ];
}
