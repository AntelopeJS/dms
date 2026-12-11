import { DEVICE_FONT_FAMILIES, HOSTED_FONTS } from "@antelopejs/dms-design";
import {
  ApplyDesignDraft,
  CreateFrontendLayer,
  type CompiledDesignValues,
  type DesignStructure,
  DiscardDesignDraft,
  GetDesign,
  UpdateDesign,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import {
  DESIGN_UPDATE_INPUT,
  designUpdateArgs,
} from "../../implementations/dms-builder/engine/design-input";
import { resolveProjectPath } from "../../config";
import {
  keepingDesignHistory,
  recordDesignWrite,
} from "../../mockup/design-history";
import { DEFAULT_DESIGN_SYSTEM } from "../../implementations/dms-builder/engine/design-systems";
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

function selectedModes(
  values: CompiledDesignValues["values"],
  patterns: readonly string[],
): CompiledDesignValues["values"] {
  return {
    light: selectedValues(values.light, patterns),
    dark: selectedValues(values.dark, patterns),
  };
}

function shownStructure(
  structure: DesignStructure,
  patterns: readonly string[],
): DesignStructure {
  const { values, increasedContrast } = structure.compiled;
  return {
    ...structure,
    compiled: {
      ...structure.compiled,
      values: selectedModes(values, patterns),
      increasedContrast: selectedModes(increasedContrast, patterns),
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
    "Reads the project's design system. `document` is what design_update changes, the project's own `design/`: `theme` (`theme.json`: `brand` name and logos, a palette per color role in `roles`, `inputRoles`), the `vision` text, and the DTCG `tokens` of its `base`, `light` and `dark` files. `compiled` lays it over the DMS default: the palette of each role (`colors`), the input roles, and the light and dark CSS values of the `variables` you name, at normal contrast in `values` and at increased contrast in `increasedContrast`. Without `design/`, it reads the DMS default with `exists: false`, and the first design_update creates the files. A `design/` laid out by hand answers `editable: false` with the `reason`: design_update cannot change it. Pass `version` back as design_update's `expectedVersion`. `edits` says where the mockup editor writes: `draft` (changes made in a mockup stay in its draft) or `direct`. With `mockup`, it reads that mockup's draft, `design/` when it has none, and `draft` lists the values it changes and its `overlaps`: values `design/` changed since, differently. When the frontend layer still holds a theme from before `design/`, `themeLayer` lists what design_update with `migrateThemeLayer: true` moves, and what stays, each with its reason.",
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

const updateDesign = defineTool({
  name: "design_update",
  title: "Update design system",
  description: withEscalationNote(
    `Changes the project's design system in \`design/\` in one transaction: the result is compiled over the DMS default before any file is written, and a refusal writes nothing. \`action\` names the user action the change carries out. \`theme\` and \`tokens\` are JSON merge patches over design_get's \`document\`: an object merges key by key, \`null\` removes a key, and another value replaces it, except that a token's \`$value\` replaces the one before whole. Tokens are DTCG 2025.10 (no \`typography\` nor \`gradient\`), and compile to the CSS variable of their path: \`ui.radius\` to \`--ui-radius\`, \`color.brand.500\` to \`--color-brand-500\`, a step of the \`brand\` palette \`theme.roles\` can name. \`base\` tokens apply in both modes, \`light\` and \`dark\` ones over them. \`font.heading\` sets the font of page titles and headings, which follow \`font.sans\` until it is set. A \`fontFamily\` token that starts with a font the builder hosts (${HOSTED_FONTS.map((font) => font.family).join(", ")}) gets its files downloaded once into \`design/fonts/\`; a font devices carry (${DEVICE_FONT_FAMILIES.join(", ")}) is used as named; a token that comes to start with another family gets it from Google Fonts (upright Latin faces from fonts.gstatic.com and its SIL Open Font License), at most 3 new families per update, and a family Google Fonts does not have is refused. A token that names one hosted or fetched font alone gets the fallbacks of its category (serif, sans-serif, monospace or cursive). A download that fails, or does not finish within 30 s, writes nothing. A logo file the builder named is deleted once no slot uses it. Pass \`expectedVersion\` from design_get: \`stale\` comes back when the files changed since. Answers the new \`version\`, the palette of each role and input role, and the light and dark values that changed (\`null\` when gone), the variables Nuxt UI derives from those palettes included. With \`mockup\`, the change goes to that mockup's draft and \`design/\` does not change; refused while design_get's \`edits\` is \`direct\`. \`applyDraft\` writes the mockup's draft to \`design/\` in one write and removes it, the first step of building the mockup: each of its \`overlaps\` needs a side in \`keep\`. \`discardDraft\` removes the draft.`,
  ),
  effect: "builder",
  input: DESIGN_UPDATE_INPUT.extend({
    migrateThemeLayer: z
      .literal(true)
      .optional()
      .describe(
        "Moves the theme the frontend layer still holds into `design/` and out of the layer, in the same write, before the rest of the update. The answer's `themeLayer` lists what moved and what stayed.",
      ),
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
    migrateThemeLayer,
    mockup,
    applyDraft,
    discardDraft,
    keep,
    ...input
  }) => {
    const flagRefusal = draftFlagRefusal(applyDraft, discardDraft, keep);
    if (flagRefusal !== undefined) return opResult(flagRefusal);
    const [update, options] = designUpdateArgs(input);
    if (applyDraft || discardDraft) {
      const { action: _action, ...change } = update;
      const refusal = draftCallRefusal(
        mockup,
        migrateThemeLayer !== undefined ||
          Object.values(change).some((value) => value !== undefined),
      );
      if (refusal !== undefined) return opResult(refusal);
      return opResult(
        applyDraft
          ? await ApplyDesignDraft(mockup ?? "", { ...options, keep })
          : await DiscardDesignDraft(mockup ?? ""),
      );
    }
    const written = await UpdateDesign(
      migrateThemeLayer ? { ...update, migrateThemeLayer } : update,
      mockup === undefined ? options : { ...options, mockup },
    );
    if (written.ok && mockup === undefined) {
      await keepingDesignHistory(DEFAULT_DESIGN_SYSTEM, () =>
        recordDesignWrite(resolveProjectPath(), DEFAULT_DESIGN_SYSTEM, {
          by: "ai",
          summary: update.action,
        }),
      );
    }
    return opResult(written);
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
