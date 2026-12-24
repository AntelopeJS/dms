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
import { AxeOrientation } from "./types";
import {
  chartSeriesSchema,
  mixedSeriesDefSchema,
  baseChartOptions,
  xyChartOptions,
  circularChartOptions,
  fillOpacityOption,
  stackedOption,
  roundedCornersOption,
} from "./internal/chart-options";

/** The options `ChartLine` accepts; the factory supplies `type`. */
export const ChartLineSchema = z.object({
  ...xyChartOptions,
  strokeWidth: ui(z.number().optional(), {
    label: "Stroke width",
    group: "appearance",
    widget: "number",
    min: 0,
  }),
}) satisfies BlockOptionsFor<Omit<LineChartProps, "type">>;

/** The options `ChartArea` accepts; the factory supplies `type`. */
export const ChartAreaSchema = z.object({
  ...xyChartOptions,
  fillOpacity: fillOpacityOption(),
  stacked: stackedOption(),
}) satisfies BlockOptionsFor<Omit<AreaChartProps, "type">>;

/** The options `ChartRangeArea` accepts; the factory supplies `type`. */
export const ChartRangeAreaSchema = z.object({
  ...xyChartOptions,
  fillOpacity: fillOpacityOption(),
}) satisfies BlockOptionsFor<Omit<RangeAreaChartProps, "type">>;

/** The options `ChartBar` accepts; the factory supplies `type`. */
export const ChartBarSchema = z.object({
  ...xyChartOptions,
  stacked: stackedOption(),
  barWidth: ui(z.number().optional(), {
    label: "Bar width",
    group: "appearance",
    widget: "number",
  }),
  roundedCorners: roundedCornersOption(),
  orientation: ui(z.nativeEnum(AxeOrientation).optional(), {
    label: "Orientation",
    group: "layout",
    widget: "segmented",
  }),
}) satisfies BlockOptionsFor<Omit<BarChartProps, "type">>;

/** The options `ChartColumn` accepts; the factory supplies `type`. */
export const ChartColumnSchema = z.object({
  ...xyChartOptions,
  stacked: stackedOption(),
  columnWidth: ui(z.number().optional(), {
    label: "Column width",
    group: "appearance",
    widget: "number",
  }),
  roundedCorners: roundedCornersOption(),
}) satisfies BlockOptionsFor<Omit<ColumnChartProps, "type">>;

/** The options `ChartScatter` accepts; the factory supplies `type`. */
export const ChartScatterSchema = z.object({
  ...xyChartOptions,
  pointSize: ui(z.number().optional(), {
    label: "Point size",
    group: "appearance",
    widget: "number",
    min: 0,
  }),
  showLabels: ui(z.boolean().optional(), {
    label: "Show labels",
    group: "appearance",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<Omit<ScatterChartProps, "type">>;

/** The options `ChartMixed` accepts; the factory supplies `type`. */
export const ChartMixedSchema = z.object({
  ...xyChartOptions,
  seriesDefs: ui(z.array(mixedSeriesDefSchema).optional(), {
    label: "Series types",
    group: "data",
    widget: "json",
  }),
}) satisfies BlockOptionsFor<Omit<MixedChartProps, "type">>;

/** The options `ChartRadar` accepts; the factory supplies `type`. */
export const ChartRadarSchema = z.object({
  ...xyChartOptions,
  fillOpacity: fillOpacityOption(),
}) satisfies BlockOptionsFor<Omit<RadarChartProps, "type">>;

/** The options `ChartCandlestick` accepts; the factory supplies `type`. */
export const ChartCandlestickSchema = z.object({
  ...xyChartOptions,
}) satisfies BlockOptionsFor<Omit<CandlestickChartProps, "type">>;

/** The options `ChartDonut` accepts; the factory supplies `type`. */
export const ChartDonutSchema = z.object({
  ...circularChartOptions,
  centralLabel: ui(z.string().optional(), {
    label: "Central label",
    group: "content",
  }),
  centralSubLabel: ui(z.string().optional(), {
    label: "Central sub-label",
    group: "content",
  }),
  arcWidth: ui(z.number().optional(), {
    label: "Arc width",
    group: "appearance",
    widget: "number",
  }),
}) satisfies BlockOptionsFor<Omit<DonutChartProps, "type">>;

/** The options `ChartPie` accepts; the factory supplies `type`. */
export const ChartPieSchema = z.object({
  ...circularChartOptions,
}) satisfies BlockOptionsFor<Omit<PieChartProps, "type">>;

/** The options `ChartRadialBar` accepts; the factory supplies `type`. */
export const ChartRadialBarSchema = z.object({
  ...circularChartOptions,
  hollowSize: ui(z.string().optional(), {
    label: "Hollow size",
    group: "appearance",
  }),
  showTotal: ui(z.boolean().optional(), {
    label: "Show total",
    group: "appearance",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<Omit<RadialBarChartProps, "type">>;

/** The options `ChartHeatmap` accepts; the factory supplies `type`. */
export const ChartHeatmapSchema = z.object({
  ...baseChartOptions,
  staticDataset: ui(z.array(chartSeriesSchema).optional(), {
    label: "Static series",
    group: "advanced",
    widget: "json",
  }),
  shadeIntensity: ui(z.number().optional(), {
    label: "Shade intensity",
    group: "appearance",
    widget: "range",
    min: 0,
    max: 1,
    step: 0.05,
  }),
  distributed: ui(z.boolean().optional(), {
    label: "Distributed",
    group: "appearance",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<Omit<HeatmapChartProps, "type">>;
