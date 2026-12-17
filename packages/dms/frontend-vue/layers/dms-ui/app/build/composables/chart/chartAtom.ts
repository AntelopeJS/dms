import design from "virtual:dms-design";
import {
  MONO_FONT_FALLBACK,
  probeCssColor,
  readChartLength,
  readChartNumber,
  readChartVariable,
} from "./chartProbe";

const CHOICES = design.settingChoices;

export type ChartLegendMarker = (typeof CHOICES.legendMarker)[number];
export type ChartGridStyle = (typeof CHOICES.grid)[number];
export type ChartSeriesFill = (typeof CHOICES.seriesFill)[number];

/**
 * What the design system's `chart` atom says about how a chart draws, read
 * once per options build from the `--dms-chart-*` variables.
 */
export interface ChartAtom {
  /** Bar corner radius in px, before the bar's own size clamps it. */
  barRadius: number;
  /** The shape of the key Apex draws in its legend. */
  legendMarker: ChartLegendMarker;
  gridStyle: ChartGridStyle;
  seriesFill: ChartSeriesFill;
  /** Outline width in px: nonzero only for an outlined series fill. */
  outlineWidth: number;
  outlineColor: string;
  /** Donut ring thickness, in percent of the radius. */
  donutThickness: number;
  /** Main line width in px. */
  lineWidth: number;
  /** Comparison line width in px. */
  comparisonLineWidth: number;
  /** Font stack of the axis labels, data labels and donut centre. */
  font: string;
}

const OUTLINE_VARIABLE = "--ui-border";
const OUTLINE_FALLBACK = "var(--ui-border)";

/** Pixels the atom's unset variables stand for: the chart as it drew before the atom. */
const UNSET = {
  barRadius: 4,
  outlineWidth: 0,
  donutThickness: 24,
  lineWidth: 2.5,
  comparisonLineWidth: 1.75,
  font: MONO_FONT_FALLBACK,
};

const VARIABLES = {
  barRadius: "--dms-chart-bar-radius",
  legendMarker: "--dms-chart-marker-shape",
  gridStyle: "--dms-chart-grid-style",
  seriesFill: "--dms-chart-series-fill",
  outlineWidth: "--dms-chart-outline-width",
  donutThickness: "--dms-chart-donut-thickness",
  lineWidth: "--dms-chart-line-width",
  comparisonLineWidth: "--dms-chart-comparison-line-width",
  font: "--dms-chart-font",
  labelFont: "--font-label",
} as const;

/**
 * The value a keyword variable names among the design system's choices of its
 * setting, or the first choice for an unset or unknown one.
 */
function keyword<Value extends string>(
  choices: readonly [Value, ...Value[]],
  variable: string,
): Value {
  const named = readChartVariable(variable);
  return choices.find((choice) => choice === named) ?? choices[0];
}

/**
 * The chart font: the atom's, else the label font the chart drew in before
 * the atom, else the mono stack.
 */
function readFont(): string {
  return (
    readChartVariable(VARIABLES.font) ||
    readChartVariable(VARIABLES.labelFont) ||
    UNSET.font
  );
}

/**
 * Read the chart atom where the chart's colours are read. A variable the page
 * does not define (no DMS stylesheet) leaves the chart as it drew before the
 * atom.
 */
export function readChartAtom(): ChartAtom {
  return {
    barRadius: readChartLength(VARIABLES.barRadius) ?? UNSET.barRadius,
    legendMarker: keyword(CHOICES.legendMarker, VARIABLES.legendMarker),
    gridStyle: keyword(CHOICES.grid, VARIABLES.gridStyle),
    seriesFill: keyword(CHOICES.seriesFill, VARIABLES.seriesFill),
    outlineWidth: readChartLength(VARIABLES.outlineWidth) ?? UNSET.outlineWidth,
    outlineColor: probeCssColor(OUTLINE_VARIABLE, OUTLINE_FALLBACK),
    donutThickness:
      readChartNumber(VARIABLES.donutThickness) ?? UNSET.donutThickness,
    lineWidth: readChartLength(VARIABLES.lineWidth) ?? UNSET.lineWidth,
    comparisonLineWidth:
      readChartLength(VARIABLES.comparisonLineWidth) ??
      UNSET.comparisonLineWidth,
    font: readFont(),
  };
}
