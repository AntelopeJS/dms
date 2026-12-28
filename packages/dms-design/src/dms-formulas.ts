import { DMS_EFFECT_FORMULAS } from "./dms-effects";
import { SIDEBAR_SCHEME } from "./dms-sidebar-nav";
import { STYLE_SHADOW_FORMULAS } from "./dms-surface";
import type { Formulas } from "./formulas";

/** The formulas of the DMS default per scheme: the `formulas` of `dmsDefaultDesign()`. */
export const DMS_FORMULAS: Formulas = {
  base: {
    "--default-font-family": "var(--font-sans)",
    "--default-mono-font-family": "var(--font-mono)",
    "--font-heading": "var(--font-sans)",
    "--font-data": "var(--font-sans)",
    "--font-label": "var(--font-mono)",
    "--border-width-thick": "calc(var(--border-width-thin) * 2)",
    "--radius-pill": "calc(infinity * 1px)",
    "--default-border-width": "var(--border-width-thin)",
    "--default-ring-width": "var(--border-width-thin)",
    "--shadow-halo-sm":
      "0 0 0 3px color-mix(in srgb, currentColor 15%, transparent)",
    "--shadow-halo":
      "0 0 0 4px color-mix(in srgb, currentColor 15%, transparent)",
    "--shadow-halo-lg":
      "0 0 0 6px color-mix(in srgb, currentColor 15%, transparent)",
    "--shadow-halo-xl":
      "0 0 0 8px color-mix(in srgb, currentColor 15%, transparent)",
    "--shadow-glow": "0 0 6px currentColor",
    ...DMS_EFFECT_FORMULAS.base,
  },
  light: {
    "--dms-success-tint":
      "color-mix(in srgb, var(--ui-color-success-600) 10%, transparent)",
    "--dms-success-line":
      "color-mix(in srgb, var(--ui-color-success-600) 30%, transparent)",
    "--dms-warning-tint":
      "color-mix(in srgb, var(--ui-color-warning-500) 13%, transparent)",
    "--dms-warning-line":
      "color-mix(in srgb, var(--ui-color-warning-600) 35%, transparent)",
    "--dms-error-tint":
      "color-mix(in srgb, var(--ui-color-error-600) 8%, transparent)",
    "--dms-error-line":
      "color-mix(in srgb, var(--ui-color-error-600) 30%, transparent)",
    "--dms-info-tint":
      "color-mix(in srgb, var(--ui-color-info-600) 9%, transparent)",
    "--dms-info-line":
      "color-mix(in srgb, var(--ui-color-info-600) 30%, transparent)",
    "--default-font-family": "var(--font-sans)",
    "--default-mono-font-family": "var(--font-mono)",
    "--ui-primary": "var(--ui-color-primary-800)",
    "--dms-accent-fill": "var(--ui-color-primary-400)",
    "--dms-accent-fill-hover":
      "color-mix(in srgb, var(--ui-color-primary-400) 75%, var(--ui-color-primary-200))",
    "--dms-accent-gradient":
      "var(--dms-accent-fill) 0%, var(--ui-color-secondary-400) 100%",
    "--ui-on-primary": "var(--dms-accent-on-fill)",
    "--ui-secondary": "var(--ui-color-secondary-600)",
    "--ui-success": "var(--ui-color-success-800)",
    "--ui-warning": "var(--ui-color-warning-800)",
    "--ui-error": "var(--ui-color-error-700)",
    "--ui-info": "var(--ui-color-info-800)",
    "--ui-radius": "calc(0.5rem / 1.5)",
    "--radius-xs": "calc(var(--ui-radius) * 0.5)",
    "--radius-sm": "var(--ui-radius)",
    "--radius-md": "calc(var(--ui-radius) * 1.5)",
    "--radius-lg": "calc(var(--ui-radius) * 2)",
    "--radius-xl": "calc(var(--ui-radius) * 3)",
    "--dms-radius-tab-list": "calc(var(--ui-radius) * 1.875)",
    "--dms-radius-tab": "calc(var(--ui-radius) * 1.3125)",
    "--dms-radius-tab-badge": "calc(var(--ui-radius) * 0.75)",
    "--dms-canvas-glow": "none",
    "--dms-canvas-gradient-1":
      "color-mix(in srgb, var(--ui-color-primary-500) 8%, transparent), transparent 70%",
    "--dms-canvas-gradient-2":
      "color-mix(in srgb, var(--ui-color-secondary-500) 6%, transparent), transparent 70%",
    "--dms-stage-glow-image": "none",
    "--dms-focus-ring":
      "0 0 0 2px var(--ui-bg-muted), 0 0 0 4px color-mix(in srgb, var(--ui-color-primary-600) 55%, transparent)",
    "--dms-halo-accent":
      "0 0 0 6px color-mix(in srgb, var(--ui-color-primary-600) 12%, transparent)",
    "--dms-halo-accent-sm": "0 0 0 3px var(--dms-accent-tint)",
    "--dms-halo-error-sm": "0 0 0 3px var(--dms-error-tint)",
    "--dms-assistant-halo":
      "0 0 0 6px color-mix(in srgb, var(--ui-color-assistant-600) 10%, transparent)",
    "--dms-assistant-tint":
      "color-mix(in srgb, var(--ui-color-assistant-600) 8%, transparent)",
    "--dms-assistant-line":
      "color-mix(in srgb, var(--ui-color-assistant-600) 30%, transparent)",
    "--dms-glow-accent":
      "0 0 0 1px var(--ui-color-primary-600), 0 4px 16px color-mix(in srgb, var(--ui-color-primary-600) 18%, transparent)",
    "--dms-accent": "var(--ui-color-primary-500)",
    "--dms-accent-tint":
      "color-mix(in srgb, var(--ui-color-primary-600) 9%, transparent)",
    "--dms-accent-tint-strong":
      "color-mix(in srgb, var(--ui-color-primary-600) 15%, transparent)",
    "--dms-accent-line":
      "color-mix(in srgb, var(--ui-color-primary-600) 35%, transparent)",
    "--dms-field-border-hover":
      "color-mix(in srgb, var(--ui-border-accented) 60%, var(--ui-text-muted))",
    "--dms-fill-highlight":
      "inset 0 1px 0 rgb(255 255 255 / 0.45), 0 1px 2px color-mix(in srgb, var(--ui-color-primary-950) 18%, transparent)",
    "--dms-chart-1": "var(--ui-color-primary-400)",
    "--dms-chart-2": "var(--ui-color-secondary-500)",
    "--dms-chart-3": "var(--ui-color-primary-700)",
    "--dms-chart-4": "color-mix(in srgb, #f59e0b 80%, white)",
    "--dms-sparkline": "var(--ui-color-primary-600)",
    ...SIDEBAR_SCHEME,
    ...STYLE_SHADOW_FORMULAS.light,
    ...DMS_EFFECT_FORMULAS.light,
  },
  dark: {
    "--dms-success-tint":
      "color-mix(in srgb, var(--ui-color-success-400) 12%, transparent)",
    "--dms-success-line":
      "color-mix(in srgb, var(--ui-color-success-400) 40%, transparent)",
    "--dms-warning-tint":
      "color-mix(in srgb, var(--ui-color-warning-400) 12%, transparent)",
    "--dms-warning-line":
      "color-mix(in srgb, var(--ui-color-warning-400) 40%, transparent)",
    "--dms-error-tint":
      "color-mix(in srgb, var(--ui-color-error-400) 13%, transparent)",
    "--dms-error-line":
      "color-mix(in srgb, var(--ui-color-error-400) 40%, transparent)",
    "--dms-info-tint":
      "color-mix(in srgb, var(--ui-color-info-400) 10%, transparent)",
    "--dms-info-line":
      "color-mix(in srgb, var(--ui-color-info-400) 35%, transparent)",
    "--ui-primary": "var(--ui-color-primary-400)",
    "--ui-secondary": "var(--ui-color-secondary-400)",
    "--ui-success": "var(--ui-color-success-400)",
    "--ui-warning": "var(--ui-color-warning-400)",
    "--ui-error": "var(--ui-color-error-400)",
    "--ui-info": "var(--ui-color-info-400)",
    "--dms-accent-fill-hover": "var(--ui-color-primary-300)",
    "--dms-accent-gradient":
      "var(--dms-accent-fill) 0%, var(--ui-color-secondary-400) 100%",
    "--ui-on-primary": "var(--dms-accent-on-fill)",
    "--dms-canvas-glow":
      "radial-gradient(900px 600px at 85% -10%, var(--dms-canvas-gradient-1))",
    "--dms-canvas-gradient-1":
      "color-mix(in srgb, var(--ui-color-primary-400) 5.5%, transparent), transparent 70%",
    "--dms-canvas-gradient-2":
      "color-mix(in srgb, var(--ui-color-secondary-400) 5.5%, transparent), transparent 70%",
    "--dms-stage-glow-image":
      "radial-gradient(closest-side, color-mix(in srgb, var(--ui-color-primary-400) 10%, transparent), transparent)",
    "--dms-focus-ring":
      "0 0 0 2px var(--ui-bg-muted), 0 0 0 4px color-mix(in srgb, var(--ui-color-primary-400) 60%, transparent)",
    "--dms-halo-accent":
      "0 0 0 8px color-mix(in srgb, var(--ui-color-primary-400) 7%, transparent)",
    "--dms-halo-accent-sm": "0 0 0 3px var(--dms-accent-tint)",
    "--dms-halo-error-sm": "0 0 0 3px var(--dms-error-tint)",
    "--dms-assistant-halo":
      "0 0 0 8px color-mix(in srgb, var(--ui-color-assistant-400) 9%, transparent)",
    "--dms-assistant-tint":
      "color-mix(in srgb, var(--ui-color-assistant-400) 12%, transparent)",
    "--dms-assistant-line":
      "color-mix(in srgb, var(--ui-color-assistant-400) 40%, transparent)",
    "--dms-glow-accent":
      "0 0 0 1px var(--ui-color-primary-400), 0 0 40px color-mix(in srgb, var(--ui-color-primary-400) 25%, transparent)",
    "--dms-accent": "var(--ui-color-primary-400)",
    "--dms-accent-tint":
      "color-mix(in srgb, var(--ui-color-primary-400) 10%, transparent)",
    "--dms-accent-tint-strong":
      "color-mix(in srgb, var(--ui-color-primary-400) 16%, transparent)",
    "--dms-accent-line":
      "color-mix(in srgb, var(--ui-color-primary-400) 35%, transparent)",
    "--dms-field-border-hover":
      "color-mix(in srgb, var(--ui-border-accented) 60%, var(--ui-text-muted))",
    "--dms-chart-1": "var(--ui-color-primary-400)",
    "--dms-chart-2": "var(--ui-color-secondary-400)",
    "--dms-chart-3": "var(--ui-color-primary-200)",
    "--dms-sparkline": "var(--ui-color-primary-400)",
    ...SIDEBAR_SCHEME,
    ...STYLE_SHADOW_FORMULAS.dark,
    ...DMS_EFFECT_FORMULAS.dark,
  },
  "light-increased-contrast": {
    "--dms-success-line":
      "color-mix(in srgb, var(--ui-color-success-600) 55%, transparent)",
    "--dms-warning-line":
      "color-mix(in srgb, var(--ui-color-warning-600) 60%, transparent)",
    "--dms-error-line":
      "color-mix(in srgb, var(--ui-color-error-600) 55%, transparent)",
    "--dms-info-line":
      "color-mix(in srgb, var(--ui-color-info-600) 55%, transparent)",
    "--dms-accent-line":
      "color-mix(in srgb, var(--ui-color-primary-600) 60%, transparent)",
  },
  "dark-increased-contrast": {
    "--dms-success-line":
      "color-mix(in srgb, var(--ui-color-success-400) 60%, transparent)",
    "--dms-warning-line":
      "color-mix(in srgb, var(--ui-color-warning-400) 60%, transparent)",
    "--dms-error-line":
      "color-mix(in srgb, var(--ui-color-error-400) 60%, transparent)",
    "--dms-info-line":
      "color-mix(in srgb, var(--ui-color-info-400) 60%, transparent)",
    "--dms-accent-line":
      "color-mix(in srgb, var(--ui-color-primary-400) 60%, transparent)",
  },
};
