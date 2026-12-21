import type { ChoiceFormulas, ChoiceVariables } from "./choices";
import { radiusValue } from "./components-compile";

type ChartChoices = ChoiceFormulas["chart"];

const PILL = "calc(infinity * 1px)";

const GRADIENT =
  "linear-gradient(to left, transparent, color-mix(in srgb, var(--ui-bg) 40%, transparent))";

const HATCH =
  "repeating-linear-gradient(-45deg, transparent 0 2px, var(--ui-bg) 2px 4px)";

const fillVariables = (
  fill: string,
  outline: string,
  first: string,
  later: string,
): ChoiceVariables => ({
  "--dms-chart-series-fill": fill,
  "--dms-chart-outline-width": outline,
  "--dms-chart-fill-image": first,
  "--dms-chart-secondary-fill-image": later,
});

const lineVariables = (
  line: string,
  comparison: string,
  sparkline: string,
): ChoiceVariables => ({
  "--dms-chart-line-width": line,
  "--dms-chart-comparison-line-width": comparison,
  "--dms-chart-sparkline-width": sparkline,
});

const donut = (thickness: string): ChoiceVariables => ({
  "--dms-chart-donut-thickness": thickness,
});

const barRadius = (value: string): ChoiceVariables => ({
  "--dms-chart-bar-radius": value,
});

/**
 * The legend key's corner and its shape: Apex draws the key as an SVG shape
 * inside the element the corner clips, so the corner alone leaves a square.
 */
const marker = (radius: string, form: string): ChoiceVariables => ({
  "--dms-chart-marker-radius": radius,
  "--dms-chart-marker-shape": form,
});

/** The corner of `default`: 4 px in every design, whatever its `ui.radius`. */
const DEFAULT_BAR_RADIUS = "4px";

/**
 * The variables of the `chart` atom's choices. The first value of each key is
 * the DMS default's look: the corner and the 4 px legend marker the charts draw, solid
 * grid lines, flat series, a 24 percent ring, the strokes of 2.5, 1.75 and 2 px,
 * and the axes and data labels in the label font.
 */
export const CHART_CHOICES: ChartChoices = {
  barRadius: {
    default: barRadius(DEFAULT_BAR_RADIUS),
    none: barRadius(radiusValue("none")),
    xs: barRadius(radiusValue("xs")),
    sm: barRadius(radiusValue("sm")),
    md: barRadius(radiusValue("md")),
    lg: barRadius(radiusValue("lg")),
    xl: barRadius(radiusValue("xl")),
    "2xl": barRadius(radiusValue("2xl")),
    full: barRadius(radiusValue("full")),
  },
  legendMarker: {
    square: marker("var(--radius-xs)", "square"),
    circle: marker(PILL, "circle"),
  },
  grid: {
    solid: { "--dms-chart-grid-style": "solid" },
    dashed: { "--dms-chart-grid-style": "dashed" },
    none: { "--dms-chart-grid-style": "none" },
  },
  seriesFill: {
    flat: fillVariables("flat", "0px", "none", "none"),
    gradient: fillVariables("gradient", "0px", GRADIENT, GRADIENT),
    outlined: fillVariables(
      "outlined",
      "var(--border-width-thin)",
      "none",
      "none",
    ),
    hatched: fillVariables("hatched", "0px", "none", HATCH),
  },
  donutThickness: {
    regular: donut("24"),
    thin: donut("14"),
    thick: donut("40"),
  },
  lineWidth: {
    regular: lineVariables("2.5px", "1.75px", "2px"),
    thin: lineVariables("1.5px", "1px", "1.5px"),
    thick: lineVariables("3.5px", "2.5px", "3px"),
  },
  labelFont: {
    label: { "--dms-chart-font": "var(--font-label)" },
    data: { "--dms-chart-font": "var(--font-data)" },
  },
};
