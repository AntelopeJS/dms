import type { AtomSettingKey, ComponentAtomName } from "@antelopejs/dms-design";
import {
  type DesignDocument,
  type DesignJson,
  type DesignJsonObject,
  type DesignPaletteTokens,
  type DesignRole,
  type DesignScheme,
  PALETTE_STEPS,
  type PaletteStep,
  TOKEN_FILES,
  type TokenFile,
} from "./designSystem";

/** What a rem is in px, as the dashboard's root font size draws it. */
export const PX_PER_REM = 16;

/** Tailwind's `--spacing` at 100 %, in rem: the unit of every spacing utility. */
export const NORMAL_SPACING_REM = 0.25;

/**
 * The corner radius each named choice stands for, in px: `ui` is `ui.radius`
 * (the unit the DMS derives its control radii from) and `card` is
 * `dms.radius-card`, which the DMS does not derive from it. Medium is the DMS
 * default: `ui.radius` is `0.5rem / 1.5` there and `dms.radius-card` 14 px.
 */
export const RADIUS_PRESETS = {
  none: { ui: 0, card: 0 },
  small: { ui: 3, card: 8 },
  medium: { ui: (0.5 / 1.5) * PX_PER_REM, card: 14 },
  large: { ui: 8, card: 20 },
} as const;

export const RADIUS_CHOICES = ["none", "small", "medium", "large"] as const;
export type RadiusChoice = keyof typeof RADIUS_PRESETS;

/** The density each named choice stands for, in % of normal; regular is Tailwind's own spacing. */
export const DENSITY_PRESETS = {
  compact: 88,
  regular: 100,
  comfortable: 120,
} as const;

export const DENSITY_CHOICES = ["compact", "regular", "comfortable"] as const;
export type DensityChoice = keyof typeof DENSITY_PRESETS;

/** How far two px or % values may differ and still be the same stored number. */
const SAME_VALUE = 0.005;

/** Whether two radii in px, or two densities in %, are the same stored value. */
export function isSameValue(left: number, right: number): boolean {
  return Math.abs(left - right) < SAME_VALUE;
}

/**
 * The preset nearest `value` when it lies less than one `step` from it,
 * else `value`: where a slider's drag lands when it lets go beside a mark.
 */
export function snapped(
  value: number,
  presets: readonly number[],
  step: number,
): number {
  const nearest = presets.reduce<number | undefined>(
    (best, preset) =>
      best === undefined ||
      Math.abs(preset - value) < Math.abs(best - value)
        ? preset
        : best,
    undefined,
  );
  return nearest !== undefined && Math.abs(nearest - value) < step
    ? nearest
    : value;
}

/** The presets in order of size, each with the next one up: the segments `cardRadius` draws its line along. */
const RADIUS_SEGMENTS = [
  ["none", "small"],
  ["small", "medium"],
  ["medium", "large"],
] as const;

/**
 * The `dms.radius-card` that goes with a `ui.radius` of `px`: straight lines
 * through the presets' pairs, and above the largest one the ratio of its card
 * to its `ui.radius`.
 */
export function cardRadius(px: number): number {
  const { large } = RADIUS_PRESETS;
  if (px >= large.ui) return (px * large.card) / large.ui;
  const [from, to] =
    RADIUS_SEGMENTS.find(([, upper]) => px <= RADIUS_PRESETS[upper].ui) ??
    RADIUS_SEGMENTS[0];
  const low = RADIUS_PRESETS[from];
  const high = RADIUS_PRESETS[to];
  return (
    low.card + ((px - low.ui) / (high.ui - low.ui)) * (high.card - low.card)
  );
}

export type FontSlot = "sans" | "heading" | "mono";

/** The name of the palette a seed colour writes (D39), which the primary role then reads. */
export const SEED_PALETTE = "seed";

/**
 * The palette a role's own colours live in: `seed` for primary, as a seed
 * colour always wrote it, `seed-<role>` for the others. Never the role's
 * name, which Nuxt UI aliases to the role.
 */
export function ownPalette(role: DesignRole): string {
  return role === "primary" ? SEED_PALETTE : `${SEED_PALETTE}-${role}`;
}

/** The token group of a palette: Tailwind's grey `neutral` is `old-neutral`, since Nuxt UI takes the name for the role. */
function paletteGroup(palette: string): string {
  return palette === "neutral" ? "old-neutral" : palette;
}

/** The vendor extension of `theme.json` that holds the role seeds. */
const DMS_EXTENSION = "com.antelopejs.dms";

/** What the editor made a role's palette from: the colour as typed. */
export interface RoleSeed {
  color: string;
}

/** The logo slots the Design system inspector edits: the full logo, the folded sidebar's, and the e-mails'. */
export const DESIGN_LOGO_SLOTS = ["default", "collapsed", "email"] as const;
export type DesignLogoSlot = (typeof DESIGN_LOGO_SLOTS)[number];

/** A logo file sent with a change, as design_update takes it. */
export interface DesignUpload {
  slot: DesignLogoSlot;
  mode: DesignScheme;
  contentType: string;
  base64Content: string;
}

/** What a write sends besides its action: merge patches over `design/`, as design_update takes them. */
export interface DesignPatch {
  theme?: DesignJsonObject;
  vision?: string | null;
  tokens?: Partial<Record<TokenFile, DesignJsonObject>>;
  uploads?: DesignUpload[];
}

/** One atom setting at a scope, a null value giving it back to its default. */
export interface AtomChange {
  kind: "atom";
  atom: ComponentAtomName;
  /** `*` for every instance, a role, or a role and a fill: `primary-solid`. */
  scope: string;
  key: AtomSettingKey;
  value: string | null;
}

/** Several atom settings made by one gesture, written as one change. */
interface AtomsChange {
  kind: "atoms";
  changes: readonly AtomChange[];
}

/**
 * One change of the Design system inspector. `neutral` takes a palette for
 * the role and the surfaces, or null for the DMS default's; `seed` makes
 * primary from one colour and secondary from its hue turned, nothing else;
 * `role-color` makes a role's own palette from the colour typed.
 */
export type DesignChange =
  | { kind: "role"; role: DesignRole; palette: string }
  | { kind: "neutral"; palette: string | null }
  | {
      kind: "seed";
      hex: string;
      primary: DesignPaletteTokens;
      secondary: DesignPaletteTokens;
    }
  | {
      kind: "role-color";
      role: DesignRole;
      hex: string;
      palette: DesignPaletteTokens;
    }
  | { kind: "font"; slot: FontSlot; stack: readonly string[] | null }
  | { kind: "radius"; px: number }
  | { kind: "density"; percent: number }
  | {
      kind: "token";
      file: TokenFile;
      path: string;
      type: string;
      value: DesignJson | null;
    }
  | { kind: "vision"; text: string | null }
  | AtomChange
  | AtomsChange
  | {
      kind: "logo";
      slot: DesignLogoSlot;
      mode: DesignScheme;
      upload: DesignUpload | null;
    }
  | { kind: "start"; start: string; patch: DesignPatch };

const rem = (value: number): DesignJsonObject => ({
  $type: "dimension",
  $value: { value, unit: "rem" },
});

/**
 * The step of the neutral palette each DMS surface takes in each scheme,
 * as the DMS default draws them from its own neutral; the light card
 * surface stays white.
 */
export const NEUTRAL_SURFACES: Record<
  DesignScheme,
  Record<string, PaletteStep>
> = {
  light: {
    "ui.bg-muted": "50",
    "ui.bg-elevated": "100",
    "ui.bg-accented": "200",
    "ui.border": "200",
    "ui.border-muted": "100",
    "ui.border-accented": "300",
    "ui.text-highlighted": "950",
    "ui.text": "800",
    "ui.text-toned": "700",
    "ui.text-muted": "600",
    "ui.text-dimmed": "500",
    "dms.bg-sidebar": "50",
    "dms.bg-muted": "50",
    "dms.neutral-tint": "100",
    "dms.border-top": "300",
    "dms.chart-grid": "100",
    "dms.skeleton": "200",
  },
  dark: {
    "ui.bg": "900",
    "ui.bg-muted": "950",
    "ui.bg-elevated": "800",
    "ui.bg-accented": "800",
    "ui.border": "800",
    "ui.border-muted": "900",
    "ui.border-accented": "700",
    "ui.text-highlighted": "50",
    "ui.text": "200",
    "ui.text-toned": "300",
    "ui.text-muted": "400",
    "ui.text-dimmed": "500",
    "dms.bg-sidebar": "950",
    "dms.bg-field": "950",
    "dms.bg-muted": "950",
    "dms.neutral-tint": "900",
    "dms.border-top": "700",
    "dms.chart-grid": "900",
    "dms.skeleton": "800",
  },
};

/** `value` at the dotted `path`, as nested groups of a token file. */
function atPath(path: string, value: DesignJson): DesignJsonObject {
  const [key = "", ...rest] = path.split(".");
  return { [key]: rest.length === 0 ? value : atPath(rest.join("."), value) };
}

function isObject(value: DesignJson | undefined): value is DesignJsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Merges `extra` into `into`, group by group, as two merge patches of one write. */
function merged(
  into: DesignJsonObject,
  extra: DesignJsonObject,
): DesignJsonObject {
  const result: DesignJsonObject = { ...into };
  for (const [key, value] of Object.entries(extra)) {
    const current = result[key];
    result[key] =
      isObject(current) && isObject(value) ? merged(current, value) : value;
  }
  return result;
}

function tokensAt(entries: readonly [string, DesignJson][]): DesignJsonObject {
  return entries.reduce<DesignJsonObject>(
    (all, [path, value]) => merged(all, atPath(path, value)),
    {},
  );
}

/** The surfaces drawn from `palette`, or given back to the DMS default with none. */
function surfaces(palette: string | null): DesignPatch["tokens"] {
  const file = (scheme: DesignScheme): DesignJsonObject =>
    tokensAt(
      Object.entries(NEUTRAL_SURFACES[scheme]).map(([path, step]) => [
        path,
        palette === null
          ? null
          : {
              $type: "color",
              $value: `{color.${paletteGroup(palette)}.${step}}`,
            },
      ]),
    );
  return { light: file("light"), dark: file("dark") };
}

/** The eleven tokens of `palette`, written as the own palette of `role`. */
function ownTokens(
  role: DesignRole,
  palette: DesignPaletteTokens,
): [string, DesignJson][] {
  return PALETTE_STEPS.map((step) => [
    `color.${ownPalette(role)}.${step}`,
    palette.tokens[step] ?? null,
  ]);
}

/** The merge patch over `theme.json` that sets each role's seed, a null removing it. */
function seedsPatch(
  seeds: Partial<Record<DesignRole, RoleSeed | null>>,
): DesignJsonObject {
  const records = Object.fromEntries(
    Object.entries(seeds).map(([role, seed]) => [
      role,
      seed ? { color: seed.color, palette: null, shades: null } : null,
    ]),
  );
  return { $extensions: { [DMS_EXTENSION]: { seeds: records } } };
}

/** Rounds a px value to the hundredth, as far as a stored radius is worth. */
function hundredths(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The two radii of a `ui.radius` of `px`: the DMS default's own (written as nothing) at medium, the card's from {@link cardRadius} otherwise. */
function radiusPatch(px: number): DesignPatch {
  const isDefault = isSameValue(px, RADIUS_PRESETS.medium.ui);
  return {
    tokens: {
      base: tokensAt([
        ["ui.radius", isDefault ? null : rem(px / PX_PER_REM)],
        [
          "dms.radius-card",
          isDefault ? null : rem(hundredths(cardRadius(px)) / PX_PER_REM),
        ],
      ]),
    },
  };
}

/** `spacing` at `percent` of normal, written as nothing at 100 %. */
function densityPatch(percent: number): DesignPatch {
  return {
    tokens: {
      base: {
        spacing: isSameValue(percent, 100)
          ? null
          : rem(Math.round(NORMAL_SPACING_REM * percent * 100) / 10_000),
      },
    },
  };
}

/** The merge patches that make `change`. */
export function patchOf(change: DesignChange): DesignPatch {
  switch (change.kind) {
    case "atom":
      return {
        theme: {
          components: {
            [change.atom]: { [change.scope]: { [change.key]: change.value } },
          },
        },
      };
    case "atoms":
      return change.changes
        .map(patchOf)
        .reduce<DesignPatch>((all, next) => mergedPatch(all, next), {});
    case "role":
      return {
        theme: {
          roles: { [change.role]: change.palette },
          ...seedsPatch({ [change.role]: null }),
        },
      };
    case "neutral":
      return {
        theme: {
          roles: { neutral: change.palette },
          ...seedsPatch({ neutral: null }),
        },
        tokens: surfaces(change.palette),
      };
    case "seed":
      return {
        theme: {
          roles: {
            primary: ownPalette("primary"),
            secondary: ownPalette("secondary"),
          },
          ...seedsPatch({
            primary: { color: change.hex },
            secondary: { color: change.secondary.hex },
          }),
        },
        tokens: {
          base: tokensAt([
            ...ownTokens("primary", change.primary),
            ...ownTokens("secondary", change.secondary),
          ]),
        },
      };
    case "role-color": {
      const own = ownPalette(change.role);
      const base = { base: tokensAt(ownTokens(change.role, change.palette)) };
      return {
        theme: {
          roles: { [change.role]: own },
          ...seedsPatch({ [change.role]: { color: change.hex } }),
        },
        tokens:
          change.role === "neutral" ? { ...surfaces(own), ...base } : base,
      };
    }
    case "font":
      return {
        tokens: {
          base: atPath(
            `font.${change.slot}`,
            change.stack === null
              ? null
              : { $type: "fontFamily", $value: [...change.stack] },
          ),
        },
      };
    case "radius":
      return radiusPatch(change.px);
    case "density":
      return densityPatch(change.percent);
    case "token":
      return {
        tokens: {
          [change.file]: atPath(
            change.path,
            change.value === null
              ? null
              : { $type: change.type, $value: change.value },
          ),
        },
      };
    case "vision":
      return { vision: change.text };
    case "start":
      return change.patch;
    case "logo":
      return change.upload
        ? { uploads: [change.upload] }
        : {
            theme: {
              brand: {
                logo: {
                  [change.slot]:
                    change.mode === "light" ? null : { [change.mode]: null },
                },
              },
            },
          };
  }
}

function isToken(value: DesignJson | undefined): boolean {
  return isObject(value) && "$value" in value;
}

function same(left: DesignJson | undefined, right: DesignJson | undefined) {
  return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * The merge patch that turns `from` into `to`: a key `to` lacks becomes
 * `null`, groups are compared key by key, and, in a token file, a token is
 * sent whole, since design_update replaces a token's `$value` whole.
 * Undefined when nothing differs.
 */
export function mergeDiff(
  from: DesignJson | undefined,
  to: DesignJson | undefined,
  tokens = false,
): DesignJson | undefined {
  if (same(from, to)) return undefined;
  if (to === undefined) return null;
  const isLeaf = tokens && (isToken(from) || isToken(to));
  if (!isObject(from) || !isObject(to) || isLeaf) return to;
  const patch: DesignJsonObject = {};
  for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const inner = mergeDiff(from[key], to[key], tokens);
    if (inner !== undefined) patch[key] = inner;
  }
  return patch;
}

/** The patches that bring the document `from` back to `to`: what undoes the write that made `from` out of `to`. */
export function documentPatch(
  from: DesignDocument,
  to: DesignDocument,
): DesignPatch {
  const patch: DesignPatch = {};
  const theme = mergeDiff(from.theme, to.theme);
  if (isObject(theme)) patch.theme = theme;
  if (from.vision !== to.vision) patch.vision = to.vision ?? null;
  for (const file of TOKEN_FILES) {
    const tokens = mergeDiff(from.tokens[file], to.tokens[file], true);
    if (isObject(tokens)) patch.tokens = { ...patch.tokens, [file]: tokens };
  }
  return patch;
}

function holdsMerge(
  value: DesignJson | undefined,
  patch: DesignJson,
  tokens: boolean,
): boolean {
  if (patch === null) return value === undefined;
  if (!isObject(patch) || !isObject(value) || (tokens && isToken(patch))) {
    return same(value, patch);
  }
  return Object.entries(patch).every(([key, inner]) =>
    holdsMerge(value[key], inner, tokens),
  );
}

/** Whether `document` already holds everything `patch` writes: a write of it would change nothing. */
export function documentHolds(
  document: DesignDocument,
  patch: DesignPatch,
): boolean {
  if (patch.uploads?.length) return false;
  if (patch.vision !== undefined && patch.vision !== (document.vision ?? null))
    return false;
  if (patch.theme && !holdsMerge(document.theme, patch.theme, false))
    return false;
  return TOKEN_FILES.every((file) => {
    const tokens = patch.tokens?.[file];
    return !tokens || holdsMerge(document.tokens[file], tokens, true);
  });
}

function withoutVoidRemovals(
  value: DesignJson | undefined,
  patch: DesignJson,
): DesignJson | undefined {
  if (patch === null) return value === undefined ? undefined : null;
  if (!isObject(patch) || (value !== undefined && !isObject(value))) {
    return patch;
  }
  const kept: DesignJsonObject = {};
  for (const [key, inner] of Object.entries(patch)) {
    const next = withoutVoidRemovals(
      isObject(value) ? value[key] : undefined,
      inner,
    );
    if (next !== undefined) kept[key] = next;
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}

/**
 * `patch` without the removals of keys `document` lacks: a merge patch
 * that removes an absent key still writes the groups above it, empty.
 */
export function prunedPatch(
  document: DesignDocument | undefined,
  patch: DesignPatch,
): DesignPatch {
  if (!document) return patch;
  const theme = patch.theme && withoutVoidRemovals(document.theme, patch.theme);
  const tokens = Object.fromEntries(
    TOKEN_FILES.flatMap((file) => {
      const own = patch.tokens?.[file];
      const kept = own && withoutVoidRemovals(document.tokens[file], own);
      return isObject(kept) ? [[file, kept]] : [];
    }),
  );
  return {
    ...patch,
    theme: isObject(theme) ? theme : undefined,
    tokens: Object.keys(tokens).length > 0 ? tokens : undefined,
  };
}

/** Whether `patch` changes nothing. */
export function isEmptyPatch(patch: DesignPatch): boolean {
  return Object.values(patch).every((value) => value === undefined);
}

function mergedJson(
  under: DesignJson | undefined,
  over: DesignJson | undefined,
): DesignJson | undefined {
  if (over === undefined) return under;
  if (!isObject(under) || !isObject(over)) return over;
  const merged: DesignJsonObject = { ...under };
  for (const [key, value] of Object.entries(over)) {
    const inner = mergedJson(under[key], value);
    if (inner !== undefined) merged[key] = inner;
  }
  return merged;
}

/** `under` with `over` merged on top, key by key: what applying both merge patches in turn does. */
export function mergedPatch(
  under: DesignPatch,
  over: DesignPatch,
): DesignPatch {
  const theme = mergedJson(under.theme, over.theme);
  const tokens = Object.fromEntries(
    TOKEN_FILES.flatMap((file) => {
      const merged = mergedJson(under.tokens?.[file], over.tokens?.[file]);
      return isObject(merged) ? [[file, merged]] : [];
    }),
  );
  return {
    ...under,
    ...over,
    theme: isObject(theme) ? theme : undefined,
    tokens: Object.keys(tokens).length > 0 ? tokens : undefined,
  };
}
