import type { Formulas } from "./formulas";

const BLURS = {
  "--dms-blur-veil": "4px",
  "--dms-blur-chrome": "8px",
  "--dms-blur-badge": "12px",
} as const satisfies Readonly<Record<string, string>>;

const TONES = {
  neutral: "var(--ui-bg-elevated)",
  primary: "var(--dms-accent-tint)",
  secondary: "color-mix(in oklab, var(--ui-secondary) 10%, transparent)",
  success: "var(--dms-success-tint)",
  warning: "var(--dms-warning-tint)",
  error: "var(--dms-error-tint)",
  info: "var(--dms-info-tint)",
} as const satisfies Readonly<Record<string, string>>;

const NOTICE_ROLES = ["warning", "info", "primary", "success", "error"];

function linear(angle: string, ...stops: string[]): string {
  return `linear-gradient(${angle} in oklab, ${stops.join(", ")})`;
}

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
  "--dms-checkerboard-image":
    "conic-gradient(var(--ui-bg-muted) 90deg, transparent 90deg 180deg, var(--ui-bg-muted) 180deg 270deg, transparent 270deg)",
  "--dms-skeleton-image":
    "linear-gradient(var(--dms-skeleton), var(--dms-skeleton))",
  "--dms-media-scrim-image": linear(
    "to top",
    "color-mix(in oklab, var(--color-media-overlay) 75%, transparent) 0%",
    "transparent 100%",
  ),
} as const satisfies Readonly<Record<string, string>>;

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
  base: { ...BLURS, "--dms-checkerboard-size": "20px" },
  light: { ...IMAGES, ...loadingSweep(500) },
  dark: { ...IMAGES, ...loadingSweep(400) },
};
