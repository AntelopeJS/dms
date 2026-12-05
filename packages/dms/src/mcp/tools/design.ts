import {
  DEVICE_FONT_FAMILIES,
  HOSTED_FONTS,
  type Role,
  ROLES,
} from "@antelopejs/dms-design";
import {
  ApplyDesignDraft,
  CreateFrontendLayer,
  type DesignStructure,
  DiscardDesignDraft,
  GetDesign,
  UpdateDesign,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { JsonObjectSchema } from "../json";
import { defineTool, textResult } from "../tool";
import { opResult, withEscalationNote } from "./builder-shared";

const VARIABLES = z
  .array(z.string())
  .optional()
  .describe(
    "CSS variables to answer the light and dark values of, such as `--ui-radius`; a trailing `*` takes a prefix, such as `--ui-*`.",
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

function shownStructure(
  structure: DesignStructure,
  patterns: readonly string[],
): DesignStructure {
  const { values } = structure.compiled;
  return {
    ...structure,
    compiled: {
      ...structure.compiled,
      values: {
        light: selectedValues(values.light, patterns),
        dark: selectedValues(values.dark, patterns),
      },
    },
  };
}

const MOCKUP = z
  .string()
  .optional()
  .describe(
    "A mockup's name: reads or changes the design system of that mockup's draft instead of `design/`. While `edits` is `draft`, a design change made for a mockup goes to its draft, which follows `design/` on every value it does not change, until it is applied to `design/` when the mockup is built.",
  );

const getDesign = defineTool({
  name: "design_get",
  title: "Get design system",
  description: withEscalationNote(
    "Reads the project's design system. `document` is what design_update changes, the project's own `design/`: `theme` (`theme.json`: `brand` name and logos, a palette per color role in `roles`, `inputRoles`), the `vision` text, and the DTCG `tokens` of its `base`, `light` and `dark` files. `compiled` lays it over the DMS default: the palette of each role (`colors`), the input roles, and the light and dark CSS values of the `variables` you name. Without `design/`, it reads the DMS default with `exists: false`, and the first design_update creates the files. A `design/` laid out by hand answers `editable: false` with the `reason`: design_update cannot change it. Pass `version` back as design_update's `expectedVersion`. `edits` says where the mockup editor writes: `draft` (changes made in a mockup stay in its draft) or `direct`. With `mockup`, it reads that mockup's draft, `design/` when it has none, and `draft` lists the values it changes and its `overlaps`: values `design/` changed since, differently. When the frontend layer still holds a theme from before `design/`, `themeLayer` lists what design_update with `migrateThemeLayer: true` moves, and what stays, each with its reason.",
  ),
  effect: "read",
  designContext: true,
  input: z.object({ variables: VARIABLES, mockup: MOCKUP }),
  run: async ({ variables, mockup }) => {
    const answer = await GetDesign(mockup === undefined ? {} : { mockup });
    return answer.ok
      ? textResult(
          JSON.stringify({
            ...answer,
            data: shownStructure(answer.data, variables ?? []),
          }),
        )
      : opResult(answer);
  },
});

const PALETTE = z.string().nullable().optional();

const LOGO_PATH = z.string().nullable().optional();

const LOGO_MODES = z
  .strictObject({ light: LOGO_PATH, dark: LOGO_PATH })
  .nullable()
  .optional();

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
            "The file of each slot in each mode, a file of `design/brand/` such as `brand/logo.svg`; the `email` slot takes a PNG or a JPEG, and a dark file left out follows the light one. `null` gives a slot back to the DMS logo. Send new files as `uploads`.",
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

const updateDesign = defineTool({
  name: "design_update",
  title: "Update design system",
  description: withEscalationNote(
    `Changes the project's design system in \`design/\` in one transaction: the result is compiled over the DMS default before any file is written, and a refusal writes nothing. \`action\` names the user action the change carries out. \`theme\` and \`tokens\` are JSON merge patches over design_get's \`document\`: an object merges key by key, \`null\` removes a key, and another value replaces it, except that a token's \`$value\` replaces the one before whole. Tokens are DTCG 2025.10 (no \`typography\` nor \`gradient\`), and compile to the CSS variable of their path: \`ui.radius\` to \`--ui-radius\`, \`color.brand.500\` to \`--color-brand-500\`, a step of the \`brand\` palette \`theme.roles\` can name. \`base\` tokens apply in both modes, \`light\` and \`dark\` ones over them. \`font.heading\` sets the font of page titles and headings, which follow \`font.sans\` until it is set. A \`fontFamily\` token that starts with a font the builder hosts (${HOSTED_FONTS.map((font) => font.family).join(", ")}) gets its files downloaded once into \`design/fonts/\`; a font devices carry (${DEVICE_FONT_FAMILIES.join(", ")}) is used as named; a token that comes to start with another family gets it from Google Fonts (upright Latin faces from fonts.gstatic.com and its SIL Open Font License), at most 3 new families per update, and a family Google Fonts does not have is refused. A token that names one hosted or fetched font alone gets the fallbacks of its category (serif, sans-serif, monospace or cursive). A download that fails, or does not finish within 30 s, writes nothing. A logo file the builder named is deleted once no slot uses it. Pass \`expectedVersion\` from design_get: \`stale\` comes back when the files changed since. Answers the new \`version\`, the palette of each role and input role, and the light and dark values that changed (\`null\` when gone), the variables Nuxt UI derives from those palettes included. With \`mockup\`, the change goes to that mockup's draft and \`design/\` does not change; refused while design_get's \`edits\` is \`direct\`. \`applyDraft\` writes the mockup's draft to \`design/\` in one write and removes it, the first step of building the mockup: each of its \`overlaps\` needs a side in \`keep\`. \`discardDraft\` removes the draft.`,
  ),
  effect: "builder",
  input: z.strictObject({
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
        "Logo files sent with the change, each for one slot in one mode. Each is checked, written to `design/brand/` under a name its content gives it, and set in `brand.logo` over what `theme` says; of two for one slot and mode, the last. An SVG is written sanitized, with an `svg_sanitized` warning when anything that runs or fetches was taken out.",
      ),
    migrateThemeLayer: z
      .literal(true)
      .optional()
      .describe(
        "Moves the theme the frontend layer still holds into `design/` and out of the layer, in the same write, before the rest of the update. The answer's `themeLayer` lists what moved and what stayed.",
      ),
    expectedVersion: z
      .string()
      .optional()
      .describe("The `version` design_get answered."),
    mockup: MOCKUP,
    applyDraft: z
      .literal(true)
      .optional()
      .describe(
        "Applies `mockup`'s draft to `design/`, with no other change in the same call.",
      ),
    discardDraft: z
      .literal(true)
      .optional()
      .describe(
        "Removes `mockup`'s draft, with no other change in the same call.",
      ),
    keep: z
      .record(z.string(), z.enum(["project", "draft"]))
      .optional()
      .describe(
        "With `applyDraft` only, the side kept for each overlap, by its `pointer`: `project` keeps what `design/` holds, `draft` takes the draft's value. Refused on any other call.",
      ),
  }),
  run: async ({
    expectedVersion,
    theme,
    mockup,
    applyDraft,
    discardDraft,
    keep,
    ...update
  }) => {
    const versioned = expectedVersion === undefined ? {} : { expectedVersion };
    const flagRefusal = draftFlagRefusal(applyDraft, discardDraft, keep);
    if (flagRefusal !== undefined) return opResult(flagRefusal);
    if (applyDraft || discardDraft) {
      const { action: _action, ...change } = update;
      const refusal = draftCallRefusal(
        mockup,
        theme !== undefined ||
          Object.values(change).some((value) => value !== undefined),
      );
      if (refusal !== undefined) return opResult(refusal);
      return opResult(
        applyDraft
          ? await ApplyDesignDraft(mockup ?? "", { ...versioned, keep })
          : await DiscardDesignDraft(mockup ?? ""),
      );
    }
    return opResult(
      await UpdateDesign(
        theme === undefined
          ? update
          : { ...update, theme: JsonObjectSchema.parse(theme) },
        mockup === undefined ? versioned : { ...versioned, mockup },
      ),
    );
  },
});

function invalidConfig(pointer: string, message: string | undefined) {
  return message === undefined
    ? undefined
    : {
        ok: false as const,
        error: {
          code: "invalid_config" as const,
          issues: [{ pointer, message }],
        },
      };
}

function draftFlagRefusal(
  applyDraft: true | undefined,
  discardDraft: true | undefined,
  keep: Readonly<Record<string, "project" | "draft">> | undefined,
) {
  if (applyDraft && discardDraft) {
    return invalidConfig("/applyDraft", "apply or discard the draft, not both");
  }
  return invalidConfig(
    "/keep",
    keep !== undefined && !applyDraft
      ? "`keep` picks the sides of an `applyDraft`, and goes with it only"
      : undefined,
  );
}

function draftCallRefusal(mockup: string | undefined, changes: boolean) {
  return invalidConfig(
    "/mockup",
    mockup === undefined
      ? "name the `mockup` whose draft to apply or discard"
      : changes
        ? "apply or discard a draft with no other change in the same call"
        : undefined,
  );
}

const createFrontendLayer = defineTool({
  name: "builder_create_frontend_layer",
  title: "Create frontend layer",
  description: withEscalationNote(
    "Creates the project's frontend layer, for Vue code of its own: a custom component, a page, a plugin. The design system needs none: it lives in `design/` (design_update). It writes `frontend-vue/` at the project root, with a `package.json` and an entry, and the project's frontend module that declares it: `src/frontend-module.ts`, named as `dmsFrontend` in the project's `package.json` for the frontend loader, and registered from the project's `start()` above the DMS. A layer the project registers without declaring it gets declared; a declared layer is returned unchanged, and nothing is written. The backend reloads with the registration; the frontend dev server serves the layer once restarted.",
  ),
  effect: "builder",
  designContext: true,
  input: z.object({}),
  run: async () => opResult(await CreateFrontendLayer()),
});

export const DESIGN_TOOLS = [getDesign, updateDesign, createFrontendLayer];
