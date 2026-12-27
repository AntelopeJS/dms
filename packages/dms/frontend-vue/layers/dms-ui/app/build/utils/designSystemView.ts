import { fillSurfaceTexts } from "@antelopejs/dms-design/css-image";
import dmsDefaultTokens from "@antelopejs/dms-design/dms-default/tokens/base.tokens.json";
import { z } from "zod";
import { isRecord } from "./blockPreviewChannel";
import {
  type DesignDocument,
  type DesignJson,
  type DesignRole,
  type DesignScheme,
  type DesignSnapshot,
  type DesignValues,
  PALETTE_STEPS,
  type PaletteStep,
  TOKEN_FILES,
  type TokenFile,
} from "./designSystem";
import {
  DENSITY_CHOICES,
  DENSITY_PRESETS,
  type DensityChoice,
  type DesignLogoSlot,
  type FontSlot,
  isSameValue,
  NORMAL_SPACING_REM,
  PX_PER_REM,
  RADIUS_CHOICES,
  RADIUS_PRESETS,
  type RadiusChoice,
} from "./designSystemEdits";
import {
  type ColorChange,
  ownPalette,
  type RoleSeed,
} from "./designColorEdits";

/** A palette the design declares, with each step's colour in light. */
export interface DesignPalette {
  name: string;
  steps: Readonly<Partial<Record<PaletteStep, string>>>;
  /** Whether the project's own tokens declare it, rather than the DMS default or Tailwind. */
  isProject: boolean;
}

/** The neutral palettes Tailwind ships, which the neutral role picks from. */
const NEUTRAL_PALETTES = [
  "neutral",
  "slate",
  "gray",
  "zinc",
  "stone",
  "mauve",
  "olive",
  "mist",
  "taupe",
];

const PALETTE_VARIABLE = /^--color-(.+)-(\d+)$/;

const GROUP = z.record(z.string(), z.unknown());
const REM = z.object({ value: z.number(), unit: z.string() });
const NAME = z.string().min(1);
const SHADES = z.partialRecord(z.enum(PALETTE_STEPS), z.string());
const SEED = z.union([
  z.object({ color: z.string(), shades: SHADES.optional() }),
  z.object({ palette: z.string(), shades: SHADES }),
]);
const DMS_EXTENSION = "com.antelopejs.dms";

function projectPaletteNames(
  document: DesignDocument | undefined,
): Set<string> {
  const color = GROUP.safeParse(document?.tokens.base.color);
  return new Set(
    color.success
      ? Object.keys(color.data).filter((key) => !key.startsWith("$"))
      : [],
  );
}

function isStep(step: string | undefined): step is PaletteStep {
  const steps: readonly string[] = PALETTE_STEPS;
  return step !== undefined && steps.includes(step);
}

/** Every palette of the design with its eleven steps, the project's first. */
export function designPalettes(snapshot: DesignSnapshot): DesignPalette[] {
  const steps = new Map<string, Partial<Record<PaletteStep, string>>>();
  for (const [variable, value] of Object.entries(snapshot.values.light)) {
    const [, name, step] = PALETTE_VARIABLE.exec(variable) ?? [];
    if (name === undefined || !isStep(step)) continue;
    steps.set(name, { ...steps.get(name), [step]: value });
  }
  const own = projectPaletteNames(snapshot.document);
  const palettes: DesignPalette[] = [];
  for (const [name, found] of steps) {
    const complete = PALETTE_STEPS.every((step) => found[step] !== undefined);
    if (!complete) continue;
    palettes.push({ name, steps: found, isProject: own.has(name) });
  }
  return palettes.sort(
    (left, right) => Number(right.isProject) - Number(left.isProject),
  );
}

const HEX_COLOR = /^#?(?:[\da-f]{3}|[\da-f]{6})$/i;

/** `text` as a hex colour with its `#` and its digits as typed, `#rgb` or `#rrggbb`, or undefined when it is not one. */
export function colorHex(text: string): string | undefined {
  const trimmed = text.trim();
  if (!HEX_COLOR.test(trimmed)) return undefined;
  return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

/** `text` as `#rrggbb` in lower case, or undefined when it is not a hex colour. */
function fullHex(text: string | undefined): string | undefined {
  const hex = colorHex(text ?? "")
    ?.slice(1)
    .toLowerCase();
  if (hex === undefined) return undefined;
  return `#${hex.length === 3 ? hex.replace(/(.)/g, "$1$1") : hex}`;
}

/** Whether two texts name the same hex colour, whatever their case, `#` or length. */
export function isSameColor(
  first: string | undefined,
  second: string | undefined,
): boolean {
  return fullHex(first) !== undefined && fullHex(first) === fullHex(second);
}

/** The palette the project's own `theme.json` points `role` at, or null when it leaves the role to the DMS default. */
export function ownRolePalette(
  document: DesignDocument | undefined,
  role: DesignRole,
): string | null {
  const palette = NAME.safeParse(tokenAt(document?.theme, ["roles", role]));
  return palette.success ? palette.data : null;
}

/** The colour typed for `role`, as `theme.json` keeps it, or undefined when the palette it draws was not made from one. */
export function seedColor(
  document: DesignDocument | undefined,
  role: DesignRole,
): string | undefined {
  const seed = roleSeed(document, role);
  return seed && "color" in seed ? seed.color : undefined;
}

/** What `theme.json` keeps of how the editor made the own palette of `role`, undefined while the role draws another one. */
export function roleSeed(
  document: DesignDocument | undefined,
  role: DesignRole,
): RoleSeed | undefined {
  if (ownRolePalette(document, role) !== ownPalette(role)) return undefined;
  const seed = SEED.safeParse(
    tokenAt(document?.theme, ["$extensions", DMS_EXTENSION, "seeds", role]),
  );
  return seed.success ? seed.data : undefined;
}

/** Where deleting a design system stands: asking, with what the deletion loses, or refused, with the mockups that still name the system. */
export type DesignDeleteStep =
  | { kind: "confirm"; name: string; versions: number }
  | { kind: "refused"; name: string; mockups: readonly string[] };

/** What the seed of a neutral copied from the DMS default's names: `neutral` alone is Tailwind's true grey. */
const DMS_NEUTRAL = "dms-default";

/** The preset the neutral role stands on: the DMS default's, a palette, or a colour typed in. */
export type NeutralPreset =
  { kind: "dms" } | { kind: "palette"; name: string } | { kind: "color" };

/**
 * The preset the neutral role stands on. A palette whose shades were edited
 * by hand is still that palette, as its seed records; a neutral made from a
 * typed colour stands on no preset.
 */
export function neutralPreset(
  document: DesignDocument | undefined,
): NeutralPreset {
  const seed = roleSeed(document, "neutral");
  if (seed && "color" in seed) return { kind: "color" };
  if (seed) {
    return seed.palette === DMS_NEUTRAL
      ? { kind: "dms" }
      : { kind: "palette", name: seed.palette };
  }
  const own = ownRolePalette(document, "neutral");
  return own === null ? { kind: "dms" } : { kind: "palette", name: own };
}

/** The steps of the palette of `role` edited by hand. */
export function editedShades(
  document: DesignDocument | undefined,
  role: DesignRole,
): PaletteStep[] {
  const shades = roleSeed(document, role)?.shades ?? {};
  return PALETTE_STEPS.filter((step) => shades[step] !== undefined);
}

/**
 * The change that sets `step` of the palette of `role` to `hex`. A role on
 * its own palette keeps it and its seed, the step added to its edited
 * shades; a role on another palette, `palette`, first takes a copy of it, so
 * the roles that share it keep it, and its seed names it, or `dms-default`
 * for a neutral the project left to the DMS default. `fallback` is the colour
 * a role on its own palette with no seed kept records. Undefined for text
 * that is not a hex.
 */
export function shadeChange(
  document: DesignDocument | undefined,
  target: {
    role: DesignRole;
    palette: string | undefined;
    fallback: string | undefined;
  },
  step: PaletteStep,
  hex: string,
): ColorChange | undefined {
  const { role, palette, fallback } = target;
  const full = fullHex(hex);
  const value = full && tokenValue("color", full);
  if (!full || !value || !palette) return undefined;
  if (palette !== ownPalette(role)) {
    const isDmsNeutral =
      role === "neutral" && ownRolePalette(document, role) === null;
    const seed = {
      palette: isDmsNeutral ? DMS_NEUTRAL : palette,
      shades: { [step]: full },
    };
    return { kind: "shade", role, step, value, seed, from: palette };
  }
  const kept = roleSeed(document, role) ?? { color: fallback ?? full };
  const shades = { ...kept.shades, [step]: full };
  return { kind: "shade", role, step, value, seed: { ...kept, shades } };
}

/** The palettes the neutral role offers, in Tailwind's order. */
export function neutralPalettes(
  palettes: readonly DesignPalette[],
): DesignPalette[] {
  return NEUTRAL_PALETTES.flatMap(
    (name) => palettes.find((palette) => palette.name === name) ?? [],
  );
}

function tokenAt(tree: DesignJson | undefined, path: readonly string[]) {
  return path.reduce<unknown>(
    (node, key) => (isRecord(node) ? node[key] : undefined),
    tree,
  );
}

function remOf(
  document: DesignDocument | undefined,
  path: string,
): number | undefined {
  const value = tokenAt(document?.tokens.base, [...path.split("."), "$value"]);
  if (value === undefined) return undefined;
  const dimension = REM.safeParse(value);
  return dimension.success && dimension.data.unit === "rem"
    ? dimension.data.value
    : Number.NaN;
}

/**
 * The project's `ui.radius` in px: the DMS default's when it sets none, and
 * NaN for a value that is not in rem.
 */
export function radiusPx(document: DesignDocument | undefined): number {
  const rem = remOf(document, "ui.radius");
  return rem === undefined ? RADIUS_PRESETS.medium.ui : rem * PX_PER_REM;
}

/**
 * The project's `spacing` in % of normal: 100 when it sets none, and NaN for
 * a value that is not in rem.
 */
export function densityPercent(document: DesignDocument | undefined): number {
  const rem = remOf(document, "spacing");
  return rem === undefined ? 100 : (rem / NORMAL_SPACING_REM) * 100;
}

/** The radius choice the project's `ui.radius` makes, or `custom` for a value no choice gives. */
export function radiusChoice(
  document: DesignDocument | undefined,
): RadiusChoice | "custom" {
  const px = radiusPx(document);
  return (
    RADIUS_CHOICES.find((choice) =>
      isSameValue(RADIUS_PRESETS[choice].ui, px),
    ) ?? "custom"
  );
}

/** The density choice the project's `spacing` makes, or `custom` for a value no choice gives. */
export function densityChoice(
  document: DesignDocument | undefined,
): DensityChoice | "custom" {
  const percent = densityPercent(document);
  return (
    DENSITY_CHOICES.find((choice) =>
      isSameValue(DENSITY_PRESETS[choice], percent),
    ) ?? "custom"
  );
}

/** The first family of the font stack the design gives `slot`, unquoted. */
export function fontFamily(values: DesignValues, slot: FontSlot): string {
  const stack = values.light[`--font-${slot}`] ?? "";
  return (stack.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, "");
}

const FAMILY = z.string().min(1);

/**
 * The family the font select's default entry of `slot` names: the DMS
 * default's own for the body and the mono font, read from its tokens, and for
 * the headings the family the body uses now, since the DMS default draws
 * headings in the body font.
 */
export function defaultFontFamily(
  slot: FontSlot,
  values: DesignValues,
): string {
  if (slot === "heading") return fontFamily(values, "sans");
  return FAMILY.parse(dmsDefaultTokens.font[slot].$value.at(0));
}

/** Whether the project's own tokens set the font of `slot`, rather than the DMS default. */
export function hasOwnFont(
  document: DesignDocument | undefined,
  slot: FontSlot,
): boolean {
  return tokenAt(document?.tokens.base, ["font", slot]) !== undefined;
}

/** A public variable as the Advanced inspector lists it: its values, the token path a change writes, and whether the project sets it. */
export interface AdvancedToken {
  name: string;
  path: string;
  /** What the inspector can write for it: a colour, a dimension, or nothing for another value. */
  kind: "color" | "dimension" | undefined;
  light: string | undefined;
  dark: string | undefined;
  /** The token files of the project that set it. */
  ownFiles: TokenFile[];
  /** Whether a DMS formula gives it, rather than a token. */
  isDerived: boolean;
  description: string | undefined;
}

const HEX_VALUE = /^#[\da-f]{6}$/i;
const DIMENSION_VALUE = /^-?(?:\d+|\d*\.\d+)(?:rem|px)$/;

function kindOf(type: string | undefined, value: string | undefined) {
  if (type === "color" || (type === undefined && HEX_VALUE.test(value ?? ""))) {
    return HEX_VALUE.test(value ?? "") ? "color" : undefined;
  }
  if (
    type === "dimension" ||
    (type === undefined && DIMENSION_VALUE.test(value ?? ""))
  ) {
    return DIMENSION_VALUE.test(value ?? "") ? "dimension" : undefined;
  }
  return undefined;
}

/** The value `values` holds for the variable `name`, never one `Object.prototype` answers. */
function valueAt(
  values: Readonly<Record<string, string>>,
  name: string,
): string | undefined {
  return Object.hasOwn(values, name) ? values[name] : undefined;
}

/** The token a variable no file sets is written as: `--dms-sidebar-bg` is `dms.sidebar.bg`, any other `--group-name` is `group.name`. */
function derivedPath(name: string): string {
  return name
    .slice(2)
    .replace(
      /^(dms-sidebar|[^-]+)-/,
      (_, group: string) => `${group.replace("-", ".")}.`,
    );
}

/** The public variables of the design, with what the Advanced inspector shows and writes of each. */
export function advancedTokens(
  snapshot: Pick<DesignSnapshot, "document" | "publicVariables">,
  shown: DesignValues,
): AdvancedToken[] {
  return snapshot.publicVariables.map((variable) => {
    const path = variable.token ?? derivedPath(variable.name);
    const light = valueAt(shown.light, variable.name);
    return {
      name: variable.name,
      path,
      kind: kindOf(variable.type, light),
      light,
      dark: valueAt(shown.dark, variable.name),
      ownFiles: TOKEN_FILES.filter(
        (file) =>
          tokenAt(snapshot.document?.tokens[file], path.split(".")) !==
          undefined,
      ),
      isDerived: variable.token === undefined,
      description: variable.description,
    };
  });
}

/** The DTCG value a typed `text` gives a token of `kind`, or undefined when it is not one. */
export function tokenValue(
  kind: AdvancedToken["kind"],
  text: string,
): DesignJson | undefined {
  const hex = kind === "color" ? fullHex(text) : undefined;
  if (hex !== undefined) {
    const components = [1, 3, 5].map(
      (start) =>
        Math.round(
          (Number.parseInt(hex.slice(start, start + 2), 16) / 255) * 10_000,
        ) / 10_000,
    );
    return { colorSpace: "srgb", components, hex };
  }
  const dimension = /^(-?(?:\d+|\d*\.\d+))(rem|px)$/.exec(text);
  if (kind === "dimension" && dimension) {
    return { value: Number(dimension[1]), unit: dimension[2] ?? "rem" };
  }
  return undefined;
}

/** The brand name `design/theme.json` gives, if any. */
export function brandName(
  document: DesignDocument | undefined,
): string | undefined {
  const name = NAME.safeParse(tokenAt(document?.theme, ["brand", "name"]));
  return name.success ? name.data : undefined;
}

/** The file of the project's own logo of `slot` in `scheme`, as `design/theme.json` names it. */
export function ownLogo(
  document: DesignDocument | undefined,
  slot: DesignLogoSlot,
  scheme: DesignScheme,
): string | undefined {
  const path = NAME.safeParse(
    tokenAt(document?.theme, ["brand", "logo", slot, scheme]),
  );
  return path.success ? path.data : undefined;
}

/** The fill a solid button of each role draws in the DMS theme, which its `--ui-on-<role>` ink is chosen against. */
const ROLE_FILLS: Record<Exclude<DesignRole, "neutral">, string> = {
  primary: "--dms-accent-fill",
  secondary: "--ui-color-secondary-400",
  success: "--ui-color-success-500",
  info: "--ui-color-info-400",
  warning: "--ui-color-warning-400",
  error: "--ui-color-error-500",
};

/** The label a solid fill of a role draws: the fill, the ink, and their contrast. */
interface OnFill {
  fill: string;
  ink: string;
  ratio: number;
}

function channel(value: number): number {
  const unit = value / 255;
  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number | undefined {
  const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
  if (!match) return undefined;
  const [red, green, blue] = match
    .slice(1)
    .map((pair) => channel(Number.parseInt(pair, 16)));
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
}

/** The WCAG 2 contrast of two `#rrggbb` colours, rounded down to two decimals so a pair under a threshold never reads as reaching it, or undefined for another syntax. */
export function contrastRatio(
  first: string,
  second: string,
): number | undefined {
  const [one, two] = [luminance(first), luminance(second)];
  if (one === undefined || two === undefined) return undefined;
  const ratio = (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
  return Math.floor(ratio * 100) / 100;
}

const PRIMARY_FILL_IMAGE = "--dms-accent-fill-image";

function labelSurfaces(
  values: DesignValues,
  role: Exclude<DesignRole, "neutral">,
  scheme: DesignScheme,
  fill: string,
): readonly string[] {
  const image = values[scheme][PRIMARY_FILL_IMAGE];
  if (role !== "primary" || image === undefined) return [fill];
  return fillSurfaceTexts(fill, image) ?? [fill];
}

/** The label a solid fill of `role` draws in `scheme`, or undefined for the neutral or values that are not `#rrggbb`. The ratio is the worst the label reads at on the fill and on the stops of the gradient over it. */
export function onFill(
  values: DesignValues,
  role: DesignRole,
  scheme: DesignScheme,
): OnFill | undefined {
  if (role === "neutral") return undefined;
  const fill = values[scheme][ROLE_FILLS[role]];
  const ink = values[scheme][`--ui-on-${role}`];
  if (fill === undefined || ink === undefined) return undefined;
  const ratios = labelSurfaces(values, role, scheme, fill).map((surface) =>
    contrastRatio(surface, ink),
  );
  const worst = ratios.every((ratio) => ratio !== undefined)
    ? Math.min(...ratios)
    : undefined;
  return worst === undefined ? undefined : { fill, ink, ratio: worst };
}

/** A text size in px, whether it is written in px or in rem. */
function sizeInPx(size: string): number {
  const value = Number.parseFloat(size);
  return size.trim().endsWith("rem") ? value * PX_PER_REM : value;
}

/** The text steps of the design's type scale, smallest first: their name, size and line height. */
export function textSteps(
  values: DesignValues,
): { name: string; size: string; lineHeight: string | undefined }[] {
  return Object.entries(values.light)
    .filter(
      ([name]) => /^--text-[\w-]+$/.test(name) && !name.includes("--line"),
    )
    .map(([name, size]) => ({
      name: name.slice("--".length),
      size,
      lineHeight: values.light[`${name}--line-height`],
    }))
    .sort((left, right) => sizeInPx(left.size) - sizeInPx(right.size));
}

/** The Markdown a vision is written in, and the text each piece of markup leaves: a link's or image's label, a span's content, nothing of a block's marker. */
const VISION_MARKUP: readonly (readonly [RegExp, string])[] = [
  [/!?\[([^\]]*)\]\([^)]*\)/g, "$1"],
  [/^\s{0,3}(?:#{1,6}|[>*+-]|\d+[.)])\s+/gm, ""],
  [/(\*\*|__|~~|`|\*)(\S(?:.*?\S)?)\1/g, "$2"],
  [/\b_(\S(?:.*?\S)?)_\b/g, "$1"],
];

/** A vision as one line of plain text, its Markdown read and not shown. */
export function visionText(markdown: string): string {
  let text = markdown;
  let marked: string;
  do {
    marked = text;
    text = VISION_MARKUP.reduce(
      (left, [markup, kept]) => left.replace(markup, kept),
      marked,
    );
  } while (text !== marked);
  return text.replace(/\s+/g, " ").trim();
}
