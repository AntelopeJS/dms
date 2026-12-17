import type { ChoiceFormulas } from "./choices";
import type { ShadowStyle } from "./components";
import type { Formulas } from "./formulas";

export const STYLE_SHADOW_FORMULAS = {
  light: {
    "--dms-shadow-hard": "4px 4px 0 0 var(--ui-text-highlighted)",
    "--dms-shadow-diffuse":
      "0 12px 32px -8px color-mix(in srgb, var(--ui-color-primary-600) 30%, transparent)",
    "--dms-shadow-glow":
      "0 0 0 1px color-mix(in srgb, var(--ui-color-primary-500) 35%, transparent), 0 0 24px color-mix(in srgb, var(--ui-color-primary-500) 30%, transparent)",
  },
  dark: {
    "--dms-shadow-hard": "4px 4px 0 0 var(--ui-text-highlighted)",
    "--dms-shadow-diffuse":
      "0 12px 32px -8px color-mix(in srgb, var(--ui-color-primary-400) 35%, transparent)",
    "--dms-shadow-glow":
      "0 0 0 1px color-mix(in srgb, var(--ui-color-primary-400) 35%, transparent), 0 0 24px color-mix(in srgb, var(--ui-color-primary-400) 30%, transparent)",
  },
} as const satisfies Formulas;

export const STYLE_SHADOW_DESCRIPTIONS = {
  "--dms-shadow-hard":
    "The hard style of the shadow of cards and controls: an offset of 4 px with no blur, in the strongest text color.",
  "--dms-shadow-diffuse":
    "The diffuse style of the shadow of cards and controls: a wide, soft shadow tinted with the primary color.",
  "--dms-shadow-glow":
    "The glow style of the shadow of cards and controls: a thin ring and a halo in the primary color.",
} as const satisfies Readonly<Record<string, string>>;

const NO_SHADOW = "0 0 #0000";

const everyPart = (shadow: string) =>
  ({
    "--dms-control-shadow": shadow,
    "--dms-control-shadow-flat": shadow,
    "--dms-control-shadow-tile": shadow,
  }) as const;

const CONTROL_SHADOWS = {
  soft: {
    "--dms-control-shadow": "var(--shadow-xs)",
    "--dms-control-shadow-flat": NO_SHADOW,
    "--dms-control-shadow-tile": "var(--shadow-sm)",
  },
  none: everyPart(NO_SHADOW),
  hard: everyPart("var(--dms-shadow-hard)"),
  diffuse: everyPart("var(--dms-shadow-diffuse)"),
  glow: everyPart("var(--dms-shadow-glow)"),
} as const satisfies Readonly<
  Record<ShadowStyle, Readonly<Record<string, string>>>
>;

const CARD_SHADOWS = {
  soft: "var(--dms-shadow-card)",
  none: NO_SHADOW,
  hard: "var(--dms-shadow-hard)",
  diffuse: "var(--dms-shadow-diffuse)",
  glow: "var(--dms-shadow-glow)",
} as const satisfies Readonly<Record<ShadowStyle, string>>;

const cardShadow = (style: ShadowStyle) =>
  ({ "--dms-card-shadow": CARD_SHADOWS[style] }) as const;

export const SURFACE_CHOICES = {
  iconWell: {
    corners: {
      rounded: {
        "--dms-icon-well-radius": "var(--radius-lg)",
        "--dms-icon-well-radius-sm": "var(--radius-md)",
      },
      circle: {
        "--dms-icon-well-radius": "calc(infinity * 1px)",
        "--dms-icon-well-radius-sm": "calc(infinity * 1px)",
      },
      square: {
        "--dms-icon-well-radius": "0px",
        "--dms-icon-well-radius-sm": "0px",
      },
    },
  },
  surface: {
    border: {
      thin: { "--dms-card-border-width": "var(--border-width-thin)" },
      thick: { "--dms-card-border-width": "var(--border-width-thick)" },
      none: { "--dms-card-border-width": "0px" },
    },
    cardShadow: {
      soft: cardShadow("soft"),
      none: cardShadow("none"),
      hard: cardShadow("hard"),
      diffuse: cardShadow("diffuse"),
      glow: cardShadow("glow"),
    },
    controlShadow: CONTROL_SHADOWS,
  },
} as const satisfies Pick<ChoiceFormulas, "iconWell" | "surface">;
