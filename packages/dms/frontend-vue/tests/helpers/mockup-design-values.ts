import { compileDesign, parseDesign } from "@antelopejs/dms-design";
import { z } from "zod";
import type {
  DesignDocument,
  DesignJson,
  DesignJsonObject,
  DesignValues,
} from "../../layers/dms-ui/app/entries/utils/designSystem";

const json: z.ZodType<DesignJson> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(json),
    z.record(z.string(), json),
  ]),
);
export const group = z.record(z.string(), json);
function mergePatch(
  target: DesignJson | undefined,
  patch: DesignJson,
): DesignJson {
  const patchGroup = group.safeParse(patch);
  if (!patchGroup.success) return patch;
  const targetGroup = group.safeParse(target);
  const result = new Map(
    Object.entries(targetGroup.success ? targetGroup.data : {}),
  );
  for (const [key, value] of Object.entries(patchGroup.data)) {
    if (value === null) result.delete(key);
    else result.set(key, mergePatch(result.get(key), value));
  }
  return Object.fromEntries(result);
}

export function mergeGroup(
  target: DesignJsonObject,
  patch: DesignJsonObject = {},
): DesignJsonObject {
  const merged = group.safeParse(mergePatch(target, patch));
  return merged.success ? merged.data : {};
}

const PALETTE_500 = new Map([
  ["dms", "#4dd9e6"],
  ["violet", "#8e51ff"],
  ["emerald", "#00bc7d"],
  ["cyan", "#00b8db"],
  ["amber", "#fe9a00"],
  ["red", "#fb2c36"],
  ["neutral", "#5b6671"],
  ["slate", "#62748e"],
  ["stone", "#79716b"],
  ["rose", "#ff2056"],
]);

export const STEPS = [
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
  "950",
];

export const DEFAULT_ROLES = new Map([
  ["primary", "dms"],
  ["secondary", "violet"],
  ["success", "emerald"],
  ["info", "cyan"],
  ["warning", "amber"],
  ["error", "red"],
  ["neutral", "neutral"],
]);

const ownPalette = z.record(
  z.string(),
  z.object({ $value: z.object({ hex: z.string() }) }),
);
const ownRoles = z.object({ roles: z.record(z.string(), z.string()) });

type Steps = ReadonlyMap<string, string>;

const allSteps = (hex: string): Steps =>
  new Map(STEPS.map((step) => [step, hex]));

function palettesOf(document: DesignDocument): Map<string, Steps> {
  const palettes = new Map(
    [...PALETTE_500].map(([name, hex]) => [name, allSteps(hex)]),
  );
  const color = group.safeParse(document.tokens.base.color);
  for (const [name, steps] of Object.entries(color.success ? color.data : {})) {
    const palette = ownPalette.safeParse(steps);
    if (palette.success) {
      palettes.set(
        name,
        new Map(
          Object.entries(palette.data).map(([step, token]) => [
            step,
            token.$value.hex,
          ]),
        ),
      );
    }
  }
  return palettes;
}

export function lighter(hex: string): string {
  const channels = [1, 3, 5].map((at) =>
    Math.round((Number.parseInt(hex.slice(at, at + 2), 16) + 255) / 2)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${channels.join("")}`;
}

/** The step the fake palette puts its colour on: not 500, as for most seeds of the real one. */
export const FAKE_SEED_ANCHOR = "600";

export function rolesOf(document: DesignDocument): Map<string, string> {
  const own = ownRoles.safeParse(document.theme);
  return new Map([
    ...DEFAULT_ROLES,
    ...Object.entries(own.success ? own.data.roles : {}),
  ]);
}

const fontToken = z.object({
  font: z.object({ heading: z.object({ $value: z.array(z.string()) }) }),
});

function headingFont(document: DesignDocument): string | undefined {
  const token = fontToken.safeParse(document.tokens.base);
  return token.success
    ? token.data.font.heading.$value.map((name) => `"${name}"`).join(", ")
    : undefined;
}

const ownInk = z.object({
  ui: z.record(z.string(), z.object({ $value: z.object({ hex: z.string() }) })),
});

/** The canvas and the inks a document's own tokens give a scheme, besides the inks on each role. */
const SCHEME_INKS: ReadonlySet<string> = new Set([
  "bg",
  "text-highlighted",
  "text-muted",
]);

function ownInks(tokens: DesignJsonObject): Map<string, string> {
  const own = ownInk.safeParse(tokens);
  if (!own.success) return new Map();
  return new Map(
    Object.entries(own.data.ui)
      .filter(([name]) => name.startsWith("on-") || SCHEME_INKS.has(name))
      .map(([name, token]) => [`--ui-${name}`, token.$value.hex]),
  );
}

function luminance(hex: string): number {
  const channel = (start: number) => {
    const unit = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function inkOn(fill: string): string {
  const light = luminance(fill);
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? "#000000" : "#ffffff";
}

/**
 * The values a document compiles to here, at either contrast: each
 * palette's steps as its tokens hold them, each role's steps its palette's,
 * on each fill black or white, whichever reads better on its 500, unless the
 * project sets that ink in the scheme's tokens.
 */
export function fakeValues(document: DesignDocument): DesignValues {
  const palettes = palettesOf(document);
  const light = new Map([
    ["--font-sans", '"Geist", "Inter", ui-sans-serif, system-ui, sans-serif'],
    ["--font-mono", '"Geist Mono", ui-monospace, monospace'],
    ["--text-xs", "0.75rem"],
    ["--text-xs--line-height", "1.3333"],
    ["--text-base", "1rem"],
    ["--text-base--line-height", "1.5"],
    ["--ui-radius", "calc(0.5rem / 1.5)"],
  ]);
  for (const [palette, steps] of palettes) {
    for (const [step, hex] of steps)
      light.set(`--color-${palette}-${step}`, hex);
  }
  for (const [role, palette] of rolesOf(document)) {
    const steps = palettes.get(palette) ?? allSteps("#000000");
    for (const [step, hex] of steps)
      light.set(`--ui-color-${role}-${step}`, hex);
    const fill = steps.get("500") ?? "#000000";
    light.set(`--ui-${role}`, fill);
    light.set(`--ui-on-${role}`, inkOn(fill));
  }
  light.set(
    "--dms-accent-fill",
    light.get("--ui-color-primary-400") ?? "#000000",
  );
  light.set(
    "--font-heading",
    headingFont(document) ?? light.get("--font-sans") ?? "",
  );
  const { base, light: lightTokens, dark: darkTokens } = document.tokens;
  const values = Object.fromEntries(light);
  return {
    light: {
      ...values,
      ...Object.fromEntries(ownInks(base)),
      ...Object.fromEntries(ownInks(lightTokens)),
    },
    dark: {
      ...values,
      ...Object.fromEntries(ownInks(base)),
      ...Object.fromEntries(ownInks(darkTokens)),
    },
  };
}

/** What the design compiler writes for the atom settings `components`: the surface rules and the `ui` app config. */
export function compiledComponents(components: DesignJson) {
  const source = parseDesign((file) =>
    file === "theme.json" ? JSON.stringify({ components }) : undefined,
  );
  if (!source) throw new Error("theme.json did not parse");
  const { componentsCss, ui } = compileDesign([source]);
  return { css: componentsCss, ui };
}

/** The surface rules a document's atom settings compile to, as the design compiler writes them. */
export function fakeComponentsCss(document: DesignDocument): string {
  return compiledComponents(document.theme.components ?? {}).css;
}

/** The `ui` app config a document's atom settings compile to, as the design compiler writes it. */
export function fakeComponentUi(document: DesignDocument) {
  return compiledComponents(document.theme.components ?? {}).ui;
}
