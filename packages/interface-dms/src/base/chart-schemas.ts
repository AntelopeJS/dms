import { z } from "zod";
import { type BlockOptionsFor, ui } from "./block-registry";
import type {
  AreaChartProps,
  BarChartProps,
  CandlestickChartProps,
  ColumnChartProps,
  DonutChartProps,
  HeatmapChartProps,
  LineChartProps,
  MixedChartProps,
  PieChartProps,
  RadarChartProps,
  RadialBarChartProps,
  RangeAreaChartProps,
  ScatterChartProps,
} from "./chart";
import {
  autoYRangeOption,
  baseChartOptions,
  chartSeriesSchema,
  circularChartOptions,
  fillOpacityOption,
  mixedSeriesDefSchema,
  roundedCornersOption,
  stackedOption,
  staticSeriesOption,
  xyChartOptions,
} from "./internal/chart-options";
import { AxeOrientation } from "./types";

/** The options `ChartLine` accepts; the factory supplies `type`. */
export const ChartLineSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
  strokeWidth: ui(
    z
      .number()
      .optional()
      .describe(
        "Line width in pixels; the design system's line width when left out.",
      ),
    {
      label: "Stroke width",
      group: "appearance",
      widget: "number",
      min: 0,
    },
  ),
}) satisfies BlockOptionsFor<Omit<LineChartProps, "type">>;

/** The options `ChartArea` accepts; the factory supplies `type`. */
export const ChartAreaSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
  fillOpacity: fillOpacityOption(),
  stacked: stackedOption(),
}) satisfies BlockOptionsFor<Omit<AreaChartProps, "type">>;

/** The options `ChartRangeArea` accepts; the factory supplies `type`. */
export const ChartRangeAreaSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
  fillOpacity: fillOpacityOption(),
}) satisfies BlockOptionsFor<Omit<RangeAreaChartProps, "type">>;

/** The options `ChartBar` accepts; the factory supplies `type`. */
export const ChartBarSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
  stacked: stackedOption(),
  barWidth: ui(
    z
      .number()
      .optional()
      .describe(
        "Thickness of a bar in pixels; 60% of the room it has when left out.",
      ),
    {
      label: "Bar width",
      group: "appearance",
      widget: "number",
    },
  ),
  roundedCorners: roundedCornersOption(),
  orientation: ui(
    z
      .nativeEnum(AxeOrientation)
      .optional()
      .describe(
        "Bars run sideways when left out; vertical draws them upright.",
      ),
    {
      label: "Orientation",
      group: "layout",
      widget: "segmented",
    },
  ),
}) satisfies BlockOptionsFor<Omit<BarChartProps, "type">>;

/** The options `ChartColumn` accepts; the factory supplies `type`. */
export const ChartColumnSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
  stacked: stackedOption(),
  columnWidth: ui(
    z
      .number()
      .optional()
      .describe(
        "Width of a column in pixels; 60% of the room it has when left out.",
      ),
    {
      label: "Column width",
      group: "appearance",
      widget: "number",
    },
  ),
  roundedCorners: roundedCornersOption(),
}) satisfies BlockOptionsFor<Omit<ColumnChartProps, "type">>;

/** The options `ChartScatter` accepts; the factory supplies `type`. */
export const ChartScatterSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
  staticDataset: staticSeriesOption(chartSeriesSchema),
  pointSize: ui(
    z
      .number()
      .optional()
      .describe("Diameter of a point in pixels; 6 when left out."),
    {
      label: "Point size",
      group: "appearance",
      widget: "number",
      min: 0,
    },
  ),
  showLabels: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Writes the label of each point, or its value when it has none; off when left out.",
      ),
    {
      label: "Show labels",
      group: "appearance",
      widget: "switch",
    },
  ),
}) satisfies BlockOptionsFor<Omit<ScatterChartProps, "type">>;

/** The options `ChartMixed` accepts; the factory supplies `type`. */
export const ChartMixedSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
  seriesDefs: ui(
    z
      .array(mixedSeriesDefSchema)
      .optional()
      .describe(
        "How each series is drawn, matched by position; the last entry covers the series after it.",
      ),
    {
      label: "Series types",
      group: "data",
      widget: "json",
    },
  ),
}) satisfies BlockOptionsFor<Omit<MixedChartProps, "type">>;

/** The options `ChartRadar` accepts; the factory supplies `type`. */
export const ChartRadarSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
  staticDataset: staticSeriesOption(chartSeriesSchema),
  fillOpacity: fillOpacityOption(),
}) satisfies BlockOptionsFor<Omit<RadarChartProps, "type">>;

/** The options `ChartCandlestick` accepts; the factory supplies `type`. */
export const ChartCandlestickSchema = z.object({
  ...xyChartOptions,
  autoYRange: autoYRangeOption(),
}) satisfies BlockOptionsFor<Omit<CandlestickChartProps, "type">>;

/** The options `ChartDonut` accepts; the factory supplies `type`. */
export const ChartDonutSchema = z.object({
  ...circularChartOptions,
  centralLabel: ui(
    z
      .string()
      .optional()
      .describe("Large text in the middle of the ring, such as a total."),
    {
      label: "Central label",
      group: "content",
    },
  ),
  centralSubLabel: ui(
    z.string().optional().describe("Small text above the central label."),
    {
      label: "Central sub-label",
      group: "content",
    },
  ),
  arcWidth: ui(
    z
      .number()
      .optional()
      .describe(
        "Thickness of the ring, in percent of the radius; slices carry their percentage from 35 up.",
      ),
    {
      label: "Arc width",
      group: "appearance",
      widget: "number",
    },
  ),
}) satisfies BlockOptionsFor<Omit<DonutChartProps, "type">>;

/** The options `ChartPie` accepts; the factory supplies `type`. */
export const ChartPieSchema = z.object({
  ...circularChartOptions,
}) satisfies BlockOptionsFor<Omit<PieChartProps, "type">>;

/** The options `ChartRadialBar` accepts; the factory supplies `type`. */
export const ChartRadialBarSchema = z.object({
  ...circularChartOptions,
  hollowSize: ui(
    z
      .string()
      .optional()
      .describe(
        "Size of the empty centre, as a percentage; 60% when left out.",
      ),
    {
      label: "Hollow size",
      group: "appearance",
    },
  ),
  showTotal: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Writes the average of the rings in the centre; off when left out.",
      ),
    {
      label: "Show total",
      group: "appearance",
      widget: "switch",
    },
  ),
}) satisfies BlockOptionsFor<Omit<RadialBarChartProps, "type">>;

/** The options `ChartHeatmap` accepts; the factory supplies `type`. */
export const ChartHeatmapSchema = z.object({
  ...baseChartOptions,
  staticDataset: ui(
    z
      .array(chartSeriesSchema)
      .optional()
      .describe("Rows shown when no data source is set or it answers no data."),
    {
      label: "Static series",
      group: "advanced",
      widget: "json",
    },
  ),
  shadeIntensity: ui(
    z
      .number()
      .optional()
      .describe(
        "How much the low values fade, from 0 to 1; 0.6 when left out.",
      ),
    {
      label: "Shade intensity",
      group: "appearance",
      widget: "range",
      min: 0,
      max: 1,
      step: 0.05,
    },
  ),
  distributed: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Shades each row between its own lowest and highest value; off when left out.",
      ),
    {
      label: "Distributed",
      group: "appearance",
      widget: "switch",
    },
  ),
}) satisfies BlockOptionsFor<Omit<HeatmapChartProps, "type">>;
