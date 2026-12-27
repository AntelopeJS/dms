import {
  type DesignJson,
  type DesignJsonObject,
  type DesignPaletteTokens,
  type DesignRole,
  type DesignScheme,
  PALETTE_STEPS,
  type PaletteStep,
  type TokenFile,
} from "./designSystem";
import { tokensAt } from "./designTokenTree";

/** The merge patches a colour change writes over `theme.json` and the token files. */
interface ColorPatch {
  theme?: DesignJsonObject;
  tokens?: Partial<Record<TokenFile, DesignJsonObject>>;
}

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

/** The steps of a role's palette edited by hand, each as `#rrggbb`. */
type RoleShades = Partial<Record<PaletteStep, string>>;

/**
 * What the editor made a role's own palette from: the colour as typed, or
 * the named palette it copies, `dms-default` for the DMS default's neutral,
 * with the steps edited by hand.
 */
export type RoleSeed =
  | { color: string; shades?: RoleShades }
  | { palette: string; shades: RoleShades };

/**
 * A change of the colours of the Design system inspector. `role` points a
 * role at a named palette; `neutral` takes a palette for the role and the
 * surfaces, or null for the DMS default's; `seed` makes primary from one
 * colour and secondary from its hue turned, nothing else; `role-color` makes
 * a role's own palette from the colour typed; `shade` sets one step of a
 * role's own palette to `value`, first copying the palette `from` into it
 * when the role points at another one, and records `seed`, the role's seed
 * with the step edited.
 */
export type ColorChange =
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
  | {
      kind: "shade";
      role: DesignRole;
      step: PaletteStep;
      value: DesignJson;
      seed: RoleSeed;
      from?: string;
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
    "ui.text-dimmed": "600",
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
    "ui.text-dimmed": "400",
    "dms.bg-sidebar": "950",
    "dms.bg-field": "950",
    "dms.bg-muted": "950",
    "dms.neutral-tint": "900",
    "dms.border-top": "700",
    "dms.chart-grid": "900",
    "dms.skeleton": "800",
  },
};

/** The surfaces drawn from `palette`, or given back to the DMS default with none. */
function surfaces(palette: string | null): ColorPatch["tokens"] {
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
      seed && {
        color: "color" in seed ? seed.color : null,
        palette: "palette" in seed ? seed.palette : null,
        shades: seed.shades ? { ...seed.shades } : null,
      },
    ]),
  );
  return { $extensions: { [DMS_EXTENSION]: { seeds: records } } };
}

/** One step of a role's own palette set, the palette copied first from the one the role pointed at. */
function shadePatch(
  change: Extract<ColorChange, { kind: "shade" }>,
): ColorPatch {
  const own = ownPalette(change.role);
  const { from } = change;
  const token = { $type: "color", $value: change.value };
  const steps: [string, DesignJson][] = from
    ? PALETTE_STEPS.map((step) => [
        `color.${own}.${step}`,
        step === change.step
          ? token
          : { $type: "color", $value: `{color.${paletteGroup(from)}.${step}}` },
      ])
    : [[`color.${own}.${change.step}`, token]];
  const base = { base: tokensAt(steps) };
  const theme = seedsPatch({ [change.role]: change.seed });
  if (from === undefined) return { theme, tokens: base };
  theme.roles = { [change.role]: own };
  return {
    theme,
    tokens: change.role === "neutral" ? { ...surfaces(own), ...base } : base,
  };
}

/** The merge patches that make `change`. */
export function colorPatch(change: ColorChange): ColorPatch {
  switch (change.kind) {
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
    case "shade":
      return shadePatch(change);
  }
}
