import { HOSTED_FONTS } from "@antelopejs/dms-design";
import {
  CreateFrontendLayer,
  type DesignStructure,
  GetDesign,
  UpdateDesign,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { JsonObjectSchema } from "../json";
import { defineTool, textResult } from "../tool";
import { opResult, withEscalationNote } from "./builder-shared";

const ROLES = [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
  "neutral",
] as const;

const VARIABLES = z
  .array(z.string())
  .optional()
  .describe(
    "The CSS variables whose compiled value to answer, in light and dark, such as `--ui-radius`; a name ending in `*` takes every variable it starts, such as `--ui-color-primary-*` or `--ui-*`. Left out, no value is answered.",
  );

function matches(variable: string, pattern: string): boolean {
  return pattern.endsWith("*")
    ? variable.startsWith(pattern.slice(0, -1))
    : variable === pattern;
}

function selectedValues(
  values: Record<string, string>,
  patterns: readonly string[],
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).filter(([variable]) =>
      patterns.some((pattern) => matches(variable, pattern)),
    ),
  );
}

/** The structure as the agent reads it: the compiled values of the variables it asked for alone. */
function shownStructure(
  structure: DesignStructure,
  patterns: readonly string[] | undefined,
): DesignStructure {
  const { values, ...compiled } = structure.compiled;
  return {
    ...structure,
    compiled:
      patterns === undefined
        ? { ...compiled, values: { light: {}, dark: {} } }
        : {
            ...compiled,
            values: {
              light: selectedValues(values.light, patterns),
              dark: selectedValues(values.dark, patterns),
            },
          },
  };
}

const getDesign = defineTool({
  name: "design_get",
  title: "Get design system",
  description: withEscalationNote(
    "Reads the project's design system. `document` is the project's own `design/`, what design_update changes: `theme` (from `theme.json`: `brand.name`, `brand.logo` by slot and mode, the palette of each color role in `roles`, the role each DMS input role follows in `inputRoles`), the `vision` text, and the DTCG `tokens` of its `base`, `light` and `dark` files. `compiled` is that design laid over the DMS default: the palette each Nuxt UI color role resolves to (`colors`), the role each input role follows, and the CSS value in light and dark of the `variables` you name. A project without `design/` reads the DMS default, with `exists: false`: its first design_update creates the files. A `design/` laid out by hand in a way the builder does not write answers `editable: false` with the `reason`, and design_update cannot change it. `version` goes back as design_update's `expectedVersion`. When the project's frontend layer still holds a theme from before `design/` (custom properties in the stylesheets its entry imports, `ui.colors` and `branding.logo` in its app config, files in `public/branding/`), `themeLayer` lists what design_update with `migrateThemeLayer: true` moves into `design/`, and what stays in the layer, each with its reason.",
  ),
  effect: "read",
  input: z.object({ variables: VARIABLES }),
  run: async ({ variables }) => {
    const answer = await GetDesign();
    return answer.ok
      ? textResult(
          JSON.stringify({
            ...answer,
            data: shownStructure(answer.data, variables),
          }),
        )
      : opResult(answer);
  },
});

const PALETTE = z
  .string()
  .nullable()
  .optional()
  .describe(
    "A palette name: a Tailwind palette (`violet`), or one the tokens declare (`brand` for `color.brand.50` to `color.brand.950`). `null` gives the role back to the DMS default.",
  );

const LOGO_PATH = z
  .string()
  .nullable()
  .optional()
  .describe(
    "A file in `design/brand/`, as `brand/<file>`; the `email` slot takes a PNG or a JPEG. `null` gives the slot back to the DMS logo.",
  );

const LOGO_MODES = z
  .object({ light: LOGO_PATH, dark: LOGO_PATH })
  .nullable()
  .optional()
  .describe("A dark logo left out falls back to the light one.");

const THEME_PATCH = z
  .object({
    brand: z
      .object({
        name: z.string().nullable().optional(),
        logo: z
          .object({
            alt: z.string().nullable().optional(),
            default: LOGO_MODES,
            collapsed: LOGO_MODES,
            favicon: LOGO_MODES,
            email: LOGO_MODES,
          })
          .nullable()
          .optional(),
      })
      .nullable()
      .optional(),
    roles: z
      .object({
        primary: PALETTE,
        secondary: PALETTE,
        success: PALETTE,
        info: PALETTE,
        warning: PALETTE,
        error: PALETTE,
        neutral: PALETTE,
      } satisfies Record<(typeof ROLES)[number], typeof PALETTE>)
      .nullable()
      .optional(),
    inputRoles: z
      .record(z.string(), z.enum(ROLES).nullable())
      .nullable()
      .optional()
      .describe(
        'The role each DMS input role follows, such as `{ "assistant": "secondary" }`; `null` gives it back to its default.',
      ),
  })
  .optional()
  .describe("A merge patch over `document.theme`.");

const TOKEN_PATCH = JsonObjectSchema.optional();

const LOGO_UPLOAD = z.object({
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

const updateDesign = defineTool({
  name: "design_update",
  title: "Update design system",
  description: withEscalationNote(
    `Changes the project's design system in \`design/\` in one transaction: every file is checked, and the result compiled over the DMS default, before anything is written; a refusal writes nothing. \`action\` names the user action the change carries out. \`theme\` and \`tokens\` are JSON merge patches over design_get's \`document\`: an object merges key by key, \`null\` removes a key, and another value replaces it, except that a token's \`$value\` replaces the one before whole. Tokens are DTCG 2025.10: \`color\`, \`dimension\`, \`fontFamily\`, \`fontWeight\`, \`duration\`, \`cubicBezier\`, \`number\`, \`shadow\`, \`strokeStyle\`, \`border\`, \`transition\`, and \`{path}\` aliases. A token compiles to the CSS variable of its path: \`ui.radius\` to \`--ui-radius\`, \`color.brand.500\` to \`--color-brand-500\`, a step of the \`brand\` palette that \`theme.roles\` can then name. \`base\` tokens apply in both modes, \`light\` and \`dark\` ones over them. A \`fontFamily\` token that starts with a font the builder hosts (${HOSTED_FONTS.map((font) => font.family).join(", ")}) gets its files downloaded once into \`design/fonts/\`; a download that fails writes nothing. A logo the change no longer uses has its file in \`design/brand/\` deleted when the builder named it. Pass \`expectedVersion\` from design_get: \`stale\` comes back when the files changed since. Answers the new \`version\`, the palette of each role, and each variable whose compiled value changed, in light and dark (\`null\` when it went away).`,
  ),
  effect: "builder",
  input: z.object({
    action: z
      .string()
      .describe(
        "The user action this change carries out, in a few words, such as \"Use the client's violet for the buttons\". The backend log shows it, and the editor's history labels the change with it.",
      ),
    theme: THEME_PATCH,
    vision: z
      .string()
      .nullable()
      .optional()
      .describe(
        "The brand vision, in Markdown, at most 2,000 characters: what an agent reads before it designs. `null` removes it.",
      ),
    tokens: z
      .object({
        base: TOKEN_PATCH.describe(
          "A merge patch over `document.tokens.base`.",
        ),
        light: TOKEN_PATCH.describe(
          "A merge patch over `document.tokens.light`.",
        ),
        dark: TOKEN_PATCH.describe(
          "A merge patch over `document.tokens.dark`.",
        ),
      })
      .optional(),
    uploads: z
      .array(LOGO_UPLOAD)
      .optional()
      .describe(
        "Logo files sent with the change, each for one slot in one mode. Each is checked, written to `design/brand/` under a name its content gives it, and set in `brand.logo` over what `theme` says; of two for one slot and mode, the last. An SVG is written sanitized, with an `svg_sanitized` warning when anything that runs or fetches was taken out.",
      ),
    migrateThemeLayer: z
      .literal(true)
      .optional()
      .describe(
        "Moves the theme the project's frontend layer still holds into `design/` first, in the same write, and takes it out of the layer: design_get's `themeLayer` lists what moves. The answer's `themeLayer` lists what moved and what stayed, each with its reason. The rest of the update applies over the result.",
      ),
    expectedVersion: z
      .string()
      .optional()
      .describe("The `version` design_get answered."),
  }),
  run: async ({ expectedVersion, theme, ...update }) =>
    opResult(
      await UpdateDesign(
        theme === undefined
          ? update
          : { ...update, theme: JsonObjectSchema.parse(theme) },
        expectedVersion === undefined ? undefined : { expectedVersion },
      ),
    ),
});

const createFrontendLayer = defineTool({
  name: "builder_create_frontend_layer",
  title: "Create frontend layer",
  description: withEscalationNote(
    "Creates the project's frontend layer, for Vue code of its own: a custom component, a page, a plugin. The design system needs none: it lives in `design/` (design_update). It writes `frontend-vue/` at the project root, with a `package.json` and an entry, and the project's frontend module that declares it: `src/frontend-module.ts`, named as `dmsFrontend` in the project's `package.json` for the frontend loader, and registered from the project's `start()` above the DMS. A layer the project registers without declaring it gets declared; a declared layer is returned unchanged, and nothing is written. The backend reloads with the registration; the frontend dev server serves the layer once restarted.",
  ),
  effect: "builder",
  input: z.object({}),
  run: async () => opResult(await CreateFrontendLayer()),
});

export const DESIGN_TOOLS = [getDesign, updateDesign, createFrontendLayer];
