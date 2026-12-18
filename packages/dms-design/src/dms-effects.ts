import type { Formulas } from "./formulas";

/** The backdrop blur of what a veil, a floating chip or bar, and a badge covers: the steps `xs`, `sm` and `md` of Tailwind. */
const BLURS = {
  "--dms-blur-veil": "4px",
  "--dms-blur-chrome": "8px",
  "--dms-blur-badge": "12px",
} as const satisfies Readonly<Record<string, string>>;

/** The tones a card is washed in, each with its colour. The secondary tone mixes in oklab, as Tailwind mixes `secondary/10`. */
const TONES = {
  neutral: "var(--ui-bg-elevated)",
  primary: "var(--dms-accent-tint)",
  secondary: "color-mix(in oklab, var(--ui-secondary) 10%, transparent)",
  success: "var(--dms-success-tint)",
  warning: "var(--dms-warning-tint)",
  error: "var(--dms-error-tint)",
  info: "var(--dms-info-tint)",
} as const satisfies Readonly<Record<string, string>>;

/** The status roles a notice banner fades from, as the roles of Nuxt UI name them. */
const NOTICE_ROLES = ["warning", "info", "primary", "success", "error"];

/**
 * @param angle What Tailwind's `bg-linear-*` writes: `to bottom`, `100deg`.
 * @param stops The colour stops, each with its position.
 * @returns A linear gradient interpolated in oklab, as Tailwind v4 writes it.
 */
function linear(angle: string, ...stops: string[]): string {
  return `linear-gradient(${angle} in oklab, ${stops.join(", ")})`;
}

/** The images read through `var(--ui-*)` and `var(--dms-*)`, so each mode paints its own colours. */
const IMAGES = {
  ...Object.fromEntries(
    Object.entries(TONES).map(([tone, colour]) => [
      `--dms-wash-${tone}-image`,
      linear("to bottom", `${colour} 0%`, `${colour} 100%`),
    ]),
  ),
  ...Object.fromEntries(
    NOTICE_ROLES.map((role) => [
      `--dms-notice-${role}-image`,
      linear(
        "100deg",
        `color-mix(in oklab, var(--ui-${role}) 10%, transparent) 0%`,
        "transparent 70%",
      ),
    ]),
  ),
  "--dms-row-current-image": linear(
    "90deg",
    "var(--dms-accent-tint) 0%",
    "transparent 60%",
  ),
  "--dms-selection-bar-image": linear(
    "to right",
    "var(--dms-accent-tint-strong) 0%",
    "var(--dms-accent-tint) 60%",
  ),
  "--dms-selection-bar-archived-image": linear(
    "to right",
    "var(--dms-warning-tint) 0%",
    "transparent 70%",
  ),
  "--dms-workspace-mark-image": linear(
    "to bottom right",
    "var(--ui-color-primary-500) 0%",
    "var(--ui-color-primary-600) 100%",
  ),
  "--dms-avatar-image": linear(
    "135deg",
    "var(--ui-color-primary-400) 0%",
    "var(--ui-color-secondary-400) 100%",
  ),
  "--dms-veil-hidden-image":
    "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--ui-bg) 84%, transparent) 0 10px, color-mix(in srgb, var(--ui-bg) 70%, transparent) 10px 20px)",
  "--dms-veil-partial-image":
    "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--ui-warning) 10%, transparent) 0 10px, transparent 10px 20px)",
  "--dms-hatch-image":
    "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--ui-text-highlighted) 5%, transparent) 0 1px, transparent 1px 10px)",
  "--dms-sketch-image":
    "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--ui-warning) 22%, transparent) 0 6px, transparent 6px 12px)",
  "--dms-comparison-key-image":
    "repeating-linear-gradient(90deg, var(--dms-chart-2) 0 4px, transparent 4px 7px)",
  "--dms-dot-grid-image":
    "radial-gradient(var(--ui-border) 1px, transparent 1px)",
  "--dms-skeleton-image":
    "linear-gradient(var(--dms-skeleton), var(--dms-skeleton))",
  "--dms-media-scrim-image": linear(
    "to top",
    "color-mix(in oklab, var(--color-media-overlay) 75%, transparent) 0%",
    "transparent 100%",
  ),
} as const satisfies Readonly<Record<string, string>>;

/**
 * @param step The step of the assistant's palette that Nuxt UI's `--ui-assistant` reads in the scheme: 500 in light, 400 in dark.
 * @returns The sweep of the assistant's loading answer, its colour at a quarter strength between two transparent ends.
 */
function loadingSweep(step: number) {
  return {
    "--dms-loading-sweep-image": linear(
      "100deg",
      "transparent 30%",
      `color-mix(in oklab, var(--ui-color-assistant-${step}) 25%, transparent) 50%`,
      "transparent 70%",
    ),
  };
}

/**
 * The blurs and the images of the dashboard's glass and gradient looks, as
 * formulas. The dashboard reads them as `backdrop-blur-(--dms-blur-veil)` and
 * `bg-(image:--dms-wash-primary-image)`, and the design-system lint refuses
 * every other backdrop blur and gradient class, so a glass or a gradient comes
 * only from a design system. A project pins one by declaring a token of its
 * variable, such as `dms.blur-veil`.
 */
export const DMS_EFFECT_FORMULAS: Formulas = {
  base: BLURS,
  light: { ...IMAGES, ...loadingSweep(500) },
  dark: { ...IMAGES, ...loadingSweep(400) },
};
