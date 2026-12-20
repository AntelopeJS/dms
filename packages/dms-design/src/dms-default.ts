import { join } from "node:path";
import type { Role } from "./axes";
import type { ChoiceFormulas } from "./choices";
import { BUTTON_CHOICES } from "./dms-button";
import { CANVAS_CHOICES } from "./dms-canvas";
import { CHART_CHOICES } from "./dms-chart";
import { DMS_FORMULAS } from "./dms-formulas";
import { DMS_ON_COLOURS } from "./dms-on-colours";
import { DMS_PUBLIC_FORMULAS } from "./dms-public-formulas";
import { SIDEBAR_NAV_CHOICES } from "./dms-sidebar-nav";
import { SURFACE_CHOICES } from "./dms-surface";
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
    formulas: DMS_FORMULAS,
    onColours: DMS_ON_COLOURS,
    inputRoles: INPUT_ROLES,
    publicFormulas: DMS_PUBLIC_FORMULAS,
    choiceFormulas: CHOICE_FORMULAS,
  };
}
