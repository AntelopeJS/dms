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

export const RADIUS_CHOICES = ["none", "small", "medium", "large"] as const;
export type RadiusChoice = (typeof RADIUS_CHOICES)[number];

export const DENSITY_CHOICES = ["compact", "regular", "comfortable"] as const;
export type DensityChoice = (typeof DENSITY_CHOICES)[number];

export type FontSlot = "sans" | "heading" | "mono";

/** The name of the palette a seed colour writes (D39), which the primary role then reads. */
export const SEED_PALETTE = "seed";

/** The palette of the DMS default's neutral role: picking it gives the surfaces back to the DMS default. */
const DMS_NEUTRAL_PALETTE = "neutral";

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

/** One change of the Design system inspector. */
export type DesignChange =
  | { kind: "role"; role: DesignRole; palette: string }
  | { kind: "neutral"; palette: string }
  | { kind: "seed"; hex: string; palette: DesignPaletteTokens }
  | { kind: "font"; slot: FontSlot; stack: readonly string[] | null }
  | { kind: "radius"; choice: RadiusChoice }
  | { kind: "density"; choice: DensityChoice }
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

/** `ui.radius` and `dms.radius-card` (which the DMS does not derive from it) for each choice; medium is the DMS default. */
const RADII: Record<RadiusChoice, { ui: number; card: number } | null> = {
  none: { ui: 0, card: 0 },
  small: { ui: 0.1875, card: 0.5 },
  medium: null,
  large: { ui: 0.5, card: 1.25 },
};

/** Tailwind's `--spacing`, the unit of every spacing utility, for each density; regular is Tailwind's own. */
const DENSITIES: Record<DensityChoice, number | null> = {
  compact: 0.22,
  regular: null,
  comfortable: 0.3,
};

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

function surfaces(palette: string): DesignPatch["tokens"] {
  const reset = palette === DMS_NEUTRAL_PALETTE;
  const file = (scheme: DesignScheme): DesignJsonObject =>
    tokensAt(
      Object.entries(NEUTRAL_SURFACES[scheme]).map(([path, step]) => [
        path,
        reset ? null : { $type: "color", $value: `{color.${palette}.${step}}` },
      ]),
    );
  return { light: file("light"), dark: file("dark") };
}

function seedTokens(palette: DesignPaletteTokens): DesignJsonObject {
  return tokensAt(
    PALETTE_STEPS.map((step) => [
      `color.${SEED_PALETTE}.${step}`,
      palette.tokens[step] ?? null,
    ]),
  );
}

function radiusPatch(choice: RadiusChoice): DesignPatch {
  const radius = RADII[choice];
  return {
    tokens: {
      base: tokensAt([
        ["ui.radius", radius ? rem(radius.ui) : null],
        ["dms.radius-card", radius ? rem(radius.card) : null],
      ]),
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
      return { theme: { roles: { [change.role]: change.palette } } };
    case "neutral":
      return {
        theme: {
          roles: {
            neutral:
              change.palette === DMS_NEUTRAL_PALETTE ? null : change.palette,
          },
        },
        tokens: surfaces(change.palette),
      };
    case "seed":
      return {
        theme: { roles: { primary: SEED_PALETTE } },
        tokens: { base: seedTokens(change.palette) },
      };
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
      return radiusPatch(change.choice);
    case "density": {
      const spacing = DENSITIES[change.choice];
      return {
        tokens: { base: { spacing: spacing === null ? null : rem(spacing) } },
      };
    }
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
