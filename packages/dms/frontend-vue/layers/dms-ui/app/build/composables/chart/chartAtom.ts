import { ownValue } from "../../../../../dms-core/app/utils/own-value";
import {
  probeCssColor,
  readChartLength,
  readChartNumber,
  readChartVariable,
} from "./chartProbe";

export type ChartGridStyle = "solid" | "dashed" | "none";
export type ChartSeriesFill = "flat" | "gradient" | "outlined" | "hatched";

/**
 * What the design system's `chart` atom says about how a chart draws, read
 * once per options build from the `--dms-chart-*` variables.
 */
export interface ChartAtom {
  /** Bar corner radius in px, before the bar's own size clamps it. */
  barRadius: number;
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

const GRID_STYLES: Readonly<Record<ChartGridStyle, ChartGridStyle>> = {
  solid: "solid",
  dashed: "dashed",
  none: "none",
};

const SERIES_FILLS: Readonly<Record<ChartSeriesFill, ChartSeriesFill>> = {
  flat: "flat",
  gradient: "gradient",
  outlined: "outlined",
  hatched: "hatched",
};

const OUTLINE_VARIABLE = "--ui-border";
const OUTLINE_FALLBACK = "var(--ui-border)";

/** Pixels the atom's unset variables stand for: the chart as it drew before the atom. */
const UNSET = {
  barRadius: 4,
  outlineWidth: 0,
  donutThickness: 24,
  lineWidth: 2.5,
  comparisonLineWidth: 1.75,
  font: "ui-monospace, monospace",
};

const VARIABLES = {
  barRadius: "--dms-chart-bar-radius",
  gridStyle: "--dms-chart-grid-style",
  seriesFill: "--dms-chart-series-fill",
  outlineWidth: "--dms-chart-outline-width",
  donutThickness: "--dms-chart-donut-thickness",
  lineWidth: "--dms-chart-line-width",
  comparisonLineWidth: "--dms-chart-comparison-line-width",
  font: "--dms-chart-font",
  labelFont: "--font-label",
} as const;

/** The value a keyword variable names, or the first of the table for an unset or unknown one. */
function keyword<Value extends string>(
  table: Readonly<Record<Value, Value>>,
  first: Value,
  variable: string,
): Value {
  return ownValue(table, readChartVariable(variable)) ?? first;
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
    gridStyle: keyword(GRID_STYLES, "solid", VARIABLES.gridStyle),
    seriesFill: keyword(SERIES_FILLS, "flat", VARIABLES.seriesFill),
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
