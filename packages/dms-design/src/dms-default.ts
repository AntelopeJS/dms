import { join } from "node:path";
import type { Role } from "./axes";
import type { ChoiceFormulas } from "./choices";
import { BUTTON_CHOICES } from "./dms-button";
import { CANVAS_CHOICES } from "./dms-canvas";
import { CHART_CHOICES } from "./dms-chart";
import { DMS_EFFECT_FORMULAS } from "./dms-effects";
import {
  SIDEBAR_DESCRIPTIONS,
  SIDEBAR_NAV_CHOICES,
  SIDEBAR_SCHEME,
} from "./dms-sidebar-nav";
import { STYLE_SHADOW_FORMULAS, SURFACE_CHOICES } from "./dms-surface";
import type { DmsLayer, Formulas } from "./formulas";
import type { OnColour } from "./on-colours";
import { type DesignSource, readDesign } from "./read-design";

/**
 * The design system the DMS ships and the layer it adds to every design
 * system it compiles. A project's `design/` lies over `sources` and holds only
 * its differences: `compileDesign([...dms.sources, project], dms)`.
 */
export interface DmsDefaultDesign extends DmsLayer {
  /** The DMS default as DTCG: palettes, fonts, surfaces, text, borders, shadows, motion, and the roles that point at the palettes. */
  readonly sources: readonly DesignSource[];
  /**
   * The variables the DMS derives from the tokens: the accent, status,
   * focus, halo, chart and assistant colors read the role palettes
   * (`--ui-color-<role>-<step>`), so pointing a role at another palette
   * repaints them. A project pins one by declaring a token of its variable.
   */
  readonly formulas: Formulas;
  /** The input roles the formulas read, each with the role it follows by default. */
  readonly inputRoles: Readonly<Record<string, Role>>;
  /**
   * Text on the solid fill of each role, as the dashboard theme paints the
   * fills: the role's own dark end, then its 50, then black or white.
   */
  readonly onColours: Readonly<Record<string, OnColour>>;
  /** The formulas in the contract the DMS gives agents and sketches, each with what it is for. */
  readonly publicFormulas: Readonly<Record<string, string>>;
  /**
   * The variables of the named choices of the `sidebar`, `nav`, `iconWell`,
   * `surface`, `chart`, `canvas` and `button` atoms: the sidebar's layout
   * (`flush`, `floating`), the style of the active menu item (`tinted`,
   * `solid`, `outline`), the corners of the icon wells (`rounded`, `circle`,
   * `square`), the border, the shadows, the translucency and the backdrop blur
   * of the surfaces, the seven settings of the chart, the backdrop of the
   * canvas (`glow`, `none`, `wash`, `aurora`) and the fill of the primary
   * button (`solid`, `gradient`, `glow`).
   * The compiler adds those of the chosen value to the formulas.
   */
  readonly choiceFormulas: ChoiceFormulas;
}

const FORMULAS: Formulas = {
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

function roleInk(role: Role, step: number): OnColour {
  return {
    fill: `var(--ui-color-${role}-${step})`,
    inks: [`var(--ui-color-${role}-950)`, `var(--ui-color-${role}-50)`],
  };
}

/**
 * Which logo file the sidebar's brand shows, by the sidebar's own background
 * rather than the page's colour mode: the dark scheme's file where white
 * reads on it, the light scheme's file otherwise. Each variable is the
 * `display` of one of the two files.
 */
function sidebarLogo(shown: "dark" | "light"): OnColour {
  const [whiteReads, blackReads] =
    shown === "dark" ? ["block", "none"] : ["none", "block"];
  return {
    fill: "var(--dms-sidebar-bg)",
    inks: ["#ffffff", "#000000"],
    written: { "#ffffff": whiteReads, "#000000": blackReads },
  };
}

const ON_COLOURS = {
  "--dms-sidebar-logo-dark-display": sidebarLogo("dark"),
  "--dms-sidebar-logo-light-display": sidebarLogo("light"),
  "--dms-accent-on-fill": {
    fill: "var(--dms-accent-fill)",
    image: "var(--dms-accent-fill-image)",
    inks: [
      "color-mix(in srgb, var(--ui-color-primary-950) 50%, black)",
      "var(--ui-color-primary-50)",
    ],
  },
  "--ui-on-secondary": roleInk("secondary", 400),
  "--ui-on-success": roleInk("success", 500),
  "--ui-on-info": roleInk("info", 400),
  "--ui-on-warning": roleInk("warning", 400),
  "--ui-on-error": roleInk("error", 500),
} as const satisfies Readonly<Record<string, OnColour>>;

const PUBLIC_FORMULAS = {
  "--font-heading":
    "The font of page titles and headings, h1 to h3: the body font until a font.heading token sets one.",
  "--font-data":
    "The font of KPI values and amounts, and of the chart's axes and data labels when the chart atom's labelFont is data, as font-data: the body font until a font.data token sets one.",
  "--font-label":
    "The font of small labels, IDs, counts and the uppercase eyebrow, as font-label: the code font until a font.label token sets one.",
  "--border-width-thick":
    "The width of an emphasised border or divider, as border-thick, border-b-thick and divide-y-thick: twice border-width.thin until a token pins it.",
  "--radius-pill":
    "The rounding of pills, chips, status dots and every full rounding but avatars, as rounded-pill: fully round until a radius.pill token sets it.",
  "--ui-primary":
    "Text, icons and rings in the primary color on the default surfaces.",
  "--ui-secondary":
    "Text and icons in the secondary color on the default surfaces.",
  "--ui-success": "Text and icons that say success.",
  "--ui-warning": "Text and icons that warn.",
  "--ui-error": "Text and icons that say error.",
  "--ui-info": "Text and icons that inform.",
  "--ui-radius":
    "The radius unit: --radius-xs to --radius-xl, as rounded-xs to rounded-xl, are 0.5, 1, 1.5, 2 and 3 times it.",
  "--radius-xs": "Half the radius unit: badges, chips, small marks.",
  "--radius-sm": "The radius unit: small controls.",
  "--radius-md": "1.5 times the radius unit: buttons, fields, menus.",
  "--radius-lg": "2 times the radius unit: panels and popovers.",
  "--radius-xl": "3 times the radius unit: large panels and modals.",
  "--dms-accent":
    "The accent, the primary role's 500 in light and 400 in dark.",
  "--dms-accent-fill":
    "The fill of primary solid buttons and checked controls.",
  "--dms-accent-fill-hover": "The accent fill under the pointer.",
  "--dms-accent-gradient":
    "The stops of the gradient the primary solid button draws over its fill when the button atom's primaryFill is gradient or glow, a stop list with no shape. A class reads the whole image, bg-(image:--dms-accent-fill-image), which is none unless primaryFill is gradient or glow, and CSS you write can wrap the stops: linear-gradient(135deg, var(--dms-accent-gradient)). The accent fill to the secondary 400 until a gradient token dms.accent-gradient sets it.",
  "--dms-accent-on-fill": "Text and icons on the accent fill.",
  "--ui-on-primary":
    "Text and icons on a primary solid fill, the accent fill: --dms-accent-on-fill.",
  "--ui-on-secondary": "Text and icons on a secondary solid fill.",
  "--ui-on-success": "Text and icons on a success solid fill.",
  "--ui-on-info": "Text and icons on an info solid fill.",
  "--ui-on-warning": "Text and icons on a warning solid fill.",
  "--ui-on-error": "Text and icons on an error solid fill.",
  "--dms-accent-tint":
    "A translucent accent wash: selected rows, active items, hovered drop zones.",
  "--dms-accent-tint-strong": "A stronger accent wash.",
  "--dms-accent-line": "A translucent accent border.",
  "--dms-success-tint": "The fill of success badges and callouts.",
  "--dms-success-line": "The border of success badges and callouts.",
  "--dms-warning-tint": "The fill of warning badges and callouts.",
  "--dms-warning-line": "The border of warning badges and callouts.",
  "--dms-error-tint": "The fill of error badges and callouts.",
  "--dms-error-line": "The border of error badges and callouts.",
  "--dms-info-tint": "The fill of info badges and callouts.",
  "--dms-info-line": "The border of info badges and callouts.",
  "--dms-surface-card": "The surface of cards.",
  "--dms-halo-accent":
    "A soft accent halo around a large target: a drop zone, a highlighted panel, the command palette.",
  "--dms-halo-accent-sm":
    "A small accent halo around a small selected or active element: a row marker, a tab, an open trigger.",
  "--dms-halo-error-sm": "A small error halo around an invalid control.",
  "--shadow-halo-sm":
    "A halo of 3 px around a small element, such as a status dot, in its current color: shadow-halo-sm with a text color.",
  "--shadow-halo":
    "A halo of 4 px around an element, such as a status badge or an active step, in its current color: shadow-halo with a text color.",
  "--shadow-halo-lg":
    "A halo of 6 px around a large target, such as a drop zone, in its current color: shadow-halo-lg with a text color.",
  "--shadow-halo-xl":
    "A halo of 8 px around a prominent element, such as a completed state, in its current color: shadow-halo-xl with a text color.",
  "--shadow-glow":
    "A soft glow of 6 px around a status dot, in its current color: shadow-glow with a text color.",
  ...SIDEBAR_DESCRIPTIONS,
} as const satisfies Readonly<Record<string, string>>;

const CHOICE_FORMULAS = {
  ...SIDEBAR_NAV_CHOICES,
  ...SURFACE_CHOICES,
  chart: CHART_CHOICES,
  canvas: CANVAS_CHOICES,
  button: BUTTON_CHOICES,
} as const satisfies ChoiceFormulas;

const INPUT_ROLES = { assistant: "secondary" } as const satisfies Record<
  string,
  Role
>;

/**
 * Reads the design system the DMS ships, from the `dms-default` folder of
 * this package, with its formulas and input roles.
 */
export function dmsDefaultDesign(): DmsDefaultDesign {
  const source = readDesign(join(__dirname, "..", "dms-default"));
  if (source === undefined) {
    throw new Error("@antelopejs/dms-design is missing its dms-default folder");
  }
  return {
    sources: [source],
    formulas: FORMULAS,
    onColours: ON_COLOURS,
    inputRoles: INPUT_ROLES,
    publicFormulas: PUBLIC_FORMULAS,
    choiceFormulas: CHOICE_FORMULAS,
  };
}
