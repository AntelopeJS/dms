import { DEVICE_FONT_FAMILIES, HOSTED_FONTS } from "@antelopejs/dms-design";
import {
  CreateFrontendLayer,
  type CompiledDesignValues,
  type DesignStructure,
  GetDesign,
  UpdateDesign,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import {
  DESIGN_UPDATE_INPUT,
  designUpdateArgs,
} from "../../implementations/dms-builder/engine/design-input";
import { atomChoices, PRESET_LOOKS } from "../../utils/design-context";
import { resolveProjectPath } from "../../config";
import { writeWithHistory } from "../../mockup";
import { resolveDesignSystem } from "../../implementations/dms-builder/engine/design-systems";
import { defineTool, textResult } from "../tool";
import { opResult, withEscalationNote } from "./builder-shared";
import { writeGroupArgument } from "./mockup-support";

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
    "A mockup's name: reads or changes the design system that mockup uses, the one its spec's `design` names, else the platform's. Left out, the platform's design system (★), the one the live dashboard is built from.",
  );

const getDesign = defineTool({
  name: "design_get",
  title: "Get design system",
  description: withEscalationNote(
    "Reads one design system of the project: without `mockup`, the platform's (★), which the live dashboard is built from; with `mockup`, the one that mockup uses. `system` answers its `name` and whether it is the platform's (`platform`), and `directory` its folder: `design/` for `default`, `design-systems/<name>/` for another. `document` is what design_update changes, the system's own files: `theme` (`theme.json`: `brand` name and logos, `colorModes`, a palette per color role in `roles`, `inputRoles`), the `vision` text, and the DTCG `tokens` of its `base`, `light` and `dark` files. `compiled` lays it over the DMS default: the palette of each role (`colors`), the input roles, the color modes the system supports (`colorModes`, both unless its `theme.json` lists one), and the light and dark CSS values of the `variables` you name, at normal contrast in `values` and at increased contrast in `increasedContrast`. A system without `theme.json` reads as the DMS default with `exists: false`, and the first design_update creates its files. A system laid out by hand answers `editable: false` with the `reason`: design_update cannot change it. Pass `version` back as design_update's `expectedVersion`. When the frontend layer still holds a theme from before `design/`, `themeLayer` lists what design_update with `migrateThemeLayer: true` moves, and what stays, each with its reason.",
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

function presetLines(): string {
  return Object.entries(PRESET_LOOKS)
    .map(([preset, look]) => `\`${preset}\`: ${look}.`)
    .join(" ");
}

const updateDesign = defineTool({
  name: "design_update",
  title: "Update design system",
  description: withEscalationNote(
    `Changes one design system of the project in one transaction: without \`mockup\`, the platform's (★); with \`mockup\`, the one that mockup uses. The result is compiled over the DMS default before any file is written, and a refusal writes nothing. Each write is kept as a new version of the system, by \`ai\`, with \`action\` as its summary. A write to the platform's system changes the live dashboard at once: tell the user. A write to another system changes only the mockups that use it. \`preset\` starts the change from a look, applied first: the system's theme and tokens become the preset's, its brand and vision stay, and the rest of the update applies over it. \`dms-default\` starts from no differences. ${presetLines()} For a whole look request, start from the closest preset, then change only what the person asked. \`action\` names the user action the change carries out. \`theme\` and \`tokens\` are JSON merge patches over design_get's \`document\`: an object merges key by key, \`null\` removes a key, and another value replaces it, except that a token's \`$value\` replaces the one before whole. Tokens are DTCG 2025.10 (no \`typography\`), and compile to the CSS variable of their path: \`ui.radius\` to \`--ui-radius\`, \`color.brand.500\` to \`--color-brand-500\`, a step of the \`brand\` palette \`theme.roles\` can name. A \`gradient\` token's \`$value\` is its stops, an array of 2 to 8 \`{ "color", "position" }\` objects (a color or an alias to one, a position from 0 to 1 or an alias to a \`number\` token, never decreasing), and it compiles to the stop list alone, \`#7c3aed 0%, #f59e0b 100%\`, which the CSS that uses it wraps in \`linear-gradient()\`. \`base\` tokens apply in both modes, \`light\` and \`dark\` ones over them. \`theme.colorModes\` (\`["light"]\`, \`["dark"]\` or both, \`null\` for both) sets the color modes the system supports: a system with one mode renders in it whatever the person picks, and its resolver may leave out the other mode. \`font.heading\` sets the font of page titles and headings, which follow \`font.sans\` until it is set. \`font.data\` sets the font of KPI values and amounts, and of chart axes and data labels when \`theme.components.chart["*"].labelFont\` is \`data\`, and \`font.label\` the font of small labels, IDs, counts and the eyebrow: they follow \`font.sans\` and \`font.mono\` until set. \`border-width.thin\` sets the width of every border and divider, and \`radius.pill\` the rounding of pills, chips and status dots. \`theme.components\` tunes the atoms (${atomChoices()
      .map(({ name }) => name)
      .join(
        ", ",
      )}): its schema lists each atom's scopes and settings, and the design context lists their values, the first value of a named choice being the DMS default. \`theme.components.sidebar["*"].layout\` sets how the sidebar sits in the window, \`theme.components.nav["*"].active\` the style of the active menu item, in the sidebar and in the page's menus, and \`theme.components.chart["*"]\` styles every chart, the sparkline and the meter; a chart's own \`roundedCorners\`, \`showGrid\`, \`arcWidth\` and \`strokeWidth\` win over it. \`theme.components.iconWell["*"].corners\` sets the corners of the icon wells, the rank tiles and the icon chips of the rows, and \`theme.components.surface["*"]\` the width of a card's border, the shadow of the cards and of the buttons, fields and active pill tabs, \`translucency\` (\`opaque\`, \`frosted\`, \`glass\`: how much of the cards, the sidebar, the header and the menus lets the canvas show through) and \`blur\` (\`none\`, \`sm\`, \`md\`, \`lg\`, \`xl\`: the backdrop blur of those surfaces). A translucent card, sidebar or header is measured on the worst case of it over the canvas: keep the text at AA there, with a dark canvas whose stops are soft. A translucent menu or popover is measured over content of any color, so it keeps 98% (\`frosted\`) or 97% (\`glass\`) of its color. The \`hard\`, \`diffuse\` and \`glow\` shadows are formulas, which a \`shadow\` token of \`dms.shadow-hard\`, \`dms.shadow-diffuse\` or \`dms.shadow-glow\` (CSS variable \`--dms-shadow-hard\`, \`--dms-shadow-diffuse\`, \`--dms-shadow-glow\`) reshapes in both modes. \`theme.components.canvas["*"].backdrop\` sets the layer drawn behind the pages: \`wash\` draws the stops of the \`gradient\` token \`dms.canvas.gradient-1\` from top to bottom, and \`aurora\` draws them from the top left corner with those of \`dms.canvas.gradient-2\` from the bottom right one; the DMS gives each a faint tint of the primary or secondary color until a token sets it. \`theme.components.button["*"].primaryFill\` (\`solid\`, \`gradient\` or \`glow\`) sets the fill of the primary solid button: \`gradient\` draws the stops of the \`gradient\` token \`dms.accent-gradient\` over the accent fill (the accent fill to the secondary 400 until a token sets it), and \`glow\` adds the accent glow; the compiler picks the label ink that reads at 4.5:1 across the fill, every stop and the colors between the stops, else the better of black and white by its worst ratio, which Health reports when it stays under 4.5:1. The sidebar has colours of its own, the tokens \`dms.sidebar.<name>\` (CSS variable \`--dms-sidebar-<name>\`): \`bg\`, \`surface\` (its chips and outline buttons), \`field\`, \`text-highlighted\`, \`text\`, \`text-toned\`, \`text-muted\`, \`text-dimmed\`, \`border\`, \`hover\`, \`active\` (the text, tint and outline of the active item in the \`tinted\` and \`outline\` styles), \`active-fill\` (its fill in \`solid\`) and \`on-active\` (the text on that fill). Each follows the page's value until a token sets it, so a design system that sets none draws the page's colors. A dark sidebar on a light page sets \`bg\` with its \`surface\`, \`text-highlighted\`, \`text\`, \`text-toned\`, \`text-muted\`, \`text-dimmed\`, \`border\`, \`hover\` and \`on-active\`, so each text reads at 4.5:1 (AA) on the sidebar's \`bg\`; the Health panel checks it. A \`fontFamily\` token that starts with a font the builder hosts (${HOSTED_FONTS.map((font) => font.family).join(", ")}) gets its files downloaded once into the system's \`fonts/\`; a font devices carry (${DEVICE_FONT_FAMILIES.join(", ")}) is used as named; a token that comes to start with another family gets it from Google Fonts (upright Latin faces from fonts.gstatic.com and its SIL Open Font License), at most 3 new families per update, and a family Google Fonts does not have is refused. A token that names one hosted or fetched font alone gets the fallbacks of its category (serif, sans-serif, monospace or cursive). A download that fails, or does not finish within 30 s, writes nothing. A logo file the builder named is deleted once no slot uses it. Pass \`expectedVersion\` from design_get: \`stale\` comes back when the files changed since. Answers the new \`version\`, the palette of each role and input role, and the light and dark values that changed (\`null\` when gone), the variables Nuxt UI derives from those palettes included.`,
  ),
  effect: "builder",
  input: DESIGN_UPDATE_INPUT.extend({
    migrateThemeLayer: z
      .literal(true)
      .optional()
      .describe(
        "Moves the theme the frontend layer still holds into the platform's design system and out of the layer, in the same write, before the rest of the update. Refused with `mockup`. The answer's `themeLayer` lists what moved and what stayed.",
      ),
    mockup: MOCKUP,
    writeGroup: writeGroupArgument,
  }),
  run: async ({ migrateThemeLayer, mockup, writeGroup, ...input }) => {
    const [update, options] = designUpdateArgs(input);
    const change = migrateThemeLayer
      ? { ...update, migrateThemeLayer }
      : update;
    const write = () =>
      UpdateDesign(
        change,
        mockup === undefined ? options : { ...options, mockup },
      );
    const system = resolveDesignSystem(mockup);
    return opResult(
      system === undefined
        ? await write()
        : await writeWithHistory(
            resolveProjectPath(),
            system.name,
            {
              by: "ai",
              summary: update.action,
              ...(writeGroup !== undefined && { group: writeGroup }),
            },
            write,
          ),
    );
  },
});

const createFrontendLayer = defineTool({
  name: "builder_create_frontend_layer",
  title: "Create frontend layer",
  description: withEscalationNote(
    "Creates the project's frontend layer, for Vue code of its own: a custom component, a page, a plugin. The design system needs none: it lives in the project's design systems (design_update). It writes `frontend-vue/` at the project root, with a `package.json` and an entry, and the project's frontend module that declares it: `src/frontend-module.ts`, named as `dmsFrontend` in the project's `package.json` for the frontend loader, and registered from the project's `start()` above the DMS. A layer the project registers without declaring it gets declared; a declared layer is returned unchanged, and nothing is written. The backend reloads with the registration; the frontend dev server serves the layer once restarted.",
  ),
  effect: "builder",
  designContext: true,
  input: z.object({}),
  run: async () => opResult(await CreateFrontendLayer()),
});

export const DESIGN_TOOLS = [getDesign, updateDesign, createFrontendLayer];
