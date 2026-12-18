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

const mixed = (colour: string, share: number) =>
  `color-mix(in srgb, ${colour} ${share}%, transparent)`;

/**
 * Today's surfaces: the card and the floating panels are the page colour, the
 * sidebar its own colour, and the header draws no fill. The shell draws no
 * ground behind them, since the body paints the page colour already, and the
 * page of a mockup's frame is the page colour. What covers the content that
 * scrolls under it, a pinned table column or a sticky heading, is the card
 * itself, so a token that pins the card pins it too.
 */
const OPAQUE = {
  "--dms-surface-card": "var(--ui-bg)",
  "--dms-surface-sidebar": "var(--dms-sidebar-bg)",
  "--dms-surface-header": "transparent",
  "--dms-surface-popover": "var(--ui-bg)",
  "--dms-surface-cover": "var(--dms-surface-card)",
  "--dms-surface-ground": "transparent",
  "--dms-surface-ground-layer": "none",
  "--dms-surface-page": "var(--ui-bg)",
} as const;

/**
 * A translucent look: the card and the sidebar keep `share` percent of their
 * colour and let the rest of what lies behind them through. The header carries
 * a title and a few actions on a hairline, so it keeps `headerShare`, less than
 * a card. A floating panel keeps `popoverShare`, more than a card: it opens
 * over any content, which the canvas does not bound, and text on it must keep
 * AA over black, over white and over every colour in between, so it lets
 * through only a little. What lies behind the sidebar is the canvas, drawn by
 * the shell as the pages draw it, so a mockup's page, which is the page colour
 * otherwise, leaves it clear. A cover, a pinned table column or a sticky
 * heading, hides what scrolls or runs under it, so it is the page colour whole.
 */
const translucent = (
  share: number,
  headerShare: number,
  popoverShare: number,
) =>
  ({
    "--dms-surface-card": mixed("var(--ui-bg)", share),
    "--dms-surface-sidebar": mixed("var(--dms-sidebar-bg)", share),
    "--dms-surface-header": mixed("var(--ui-bg)", headerShare),
    "--dms-surface-popover": mixed("var(--ui-bg)", popoverShare),
    "--dms-surface-cover": "var(--ui-bg)",
    "--dms-surface-ground": "var(--ui-bg-muted)",
    "--dms-surface-ground-layer": "var(--dms-canvas-layer)",
    "--dms-surface-page": "transparent",
  }) as const;

/**
 * A backdrop blur: Tailwind's `sm` to `xl` blur lengths written out, since
 * Tailwind emits a `--blur-*` theme variable only when a class uses it. The
 * first step is `none`, never `blur(0)`: any other backdrop filter makes its
 * element a stacking context and a containing block, which moves pixels.
 */
const backdrop = (filter: string) =>
  ({ "--dms-surface-backdrop": filter }) as const;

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
    translucency: {
      opaque: OPAQUE,
      frosted: translucent(80, 40, 98),
      glass: translucent(60, 25, 97),
    },
    blur: {
      none: backdrop("none"),
      sm: backdrop("blur(8px)"),
      md: backdrop("blur(12px)"),
      lg: backdrop("blur(16px)"),
      xl: backdrop("blur(24px)"),
    },
  },
} as const satisfies Pick<ChoiceFormulas, "iconWell" | "surface">;
