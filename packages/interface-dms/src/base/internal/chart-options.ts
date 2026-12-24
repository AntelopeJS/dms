import { z } from "zod";
import { type BlockOptionsFor, narrowString, ui } from "../block-registry";
import {
  type ChartAnnotation,
  type ChartColorValue,
  CHART_LEGEND_POSITIONS,
  type ChartSeries,
  ChartType,
  type DonutRecord,
  type MixedChartSeriesDef,
  type YRange,
} from "../chart";
import { HttpMethod } from "../types/http";
import { blockRealtimeTopicOption } from "../display";

const COMPARISON_STYLES = ["dashed", "solid", "dimmed"] as const;

const CHART_CURVES = ["smooth", "straight", "stepline"] as const;

const X_AXIS_TYPES = ["category", "datetime", "numeric"] as const;

const keyValueSchema = z.object({ key: z.string(), value: z.string() });

const yRangeSchema = z.object({
  min: z.number(),
  max: z.number(),
}) satisfies BlockOptionsFor<YRange>;

const xValueSchema = z.union([z.string(), z.number(), z.date()]);

const chartPointSchema = z.union([
  z.number(),
  z.object({
    x: xValueSchema,
    y: z.number().nullable(),
    label: z.string().optional(),
  }),
  z.object({ x: xValueSchema, y: z.tuple([z.number(), z.number()]) }),
  z.object({
    x: xValueSchema,
    y: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  }),
]);

const xAxisSchema = z.object({
  tickAmount: z.number().optional(),
  rotate: z.number().optional(),
  hideOverlappingLabels: z.boolean().optional(),
  datetimeFormat: z
    .string()
    .optional()
    .describe(
      'ApexCharts datetime tokens, for example "dd MMM". Applies to a datetime X axis (`xaxisType: "datetime"`) on a vertical chart; a horizontal ChartBar always uses a category axis.',
    ),
});

export const chartSeriesSchema = z.object({
  name: z.string(),
  data: z.array(chartPointSchema),
  type: z.nativeEnum(ChartType).optional(),
  color: narrowString<ChartColorValue>().optional(),
}) satisfies BlockOptionsFor<ChartSeries>;

const donutRecordSchema = z.object({
  label: z.string(),
  value: z.number(),
}) satisfies BlockOptionsFor<DonutRecord>;

const annotationSchema = z.object({
  y: z.number(),
  y2: z.number().optional(),
  label: z.string().optional(),
  color: narrowString<ChartColorValue>().optional(),
  dashed: z.boolean().optional(),
}) satisfies BlockOptionsFor<ChartAnnotation>;

export const mixedSeriesDefSchema = z.object({
  name: z.string(),
  type: z.enum([
    ChartType.LINE,
    ChartType.AREA,
    ChartType.COLUMN,
    ChartType.RANGE_AREA,
  ]),
  color: narrowString<ChartColorValue>().optional(),
}) satisfies BlockOptionsFor<MixedChartSeriesDef>;

export const baseChartOptions = {
  title: ui(z.string().optional(), { label: "Title", group: "content" }),
  description: ui(z.string().optional(), {
    label: "Description",
    group: "content",
    widget: "textarea",
  }),
  color: ui(
    z
      .union([
        narrowString<ChartColorValue>(),
        z.array(narrowString<ChartColorValue>()),
      ])
      .optional(),
    { label: "Colour", group: "appearance", widget: "color" },
  ),
  height: ui(z.string().optional(), { label: "Height", group: "appearance" }),
  width: ui(z.number().optional(), {
    label: "Width",
    group: "appearance",
    widget: "number",
  }),
  showTooltip: ui(z.boolean().default(true), {
    label: "Show tooltip",
    group: "appearance",
    widget: "switch",
  }),
  showLegend: ui(z.boolean().default(true), {
    label: "Show legend",
    group: "appearance",
    widget: "switch",
  }),
  legendPosition: ui(z.enum(CHART_LEGEND_POSITIONS).optional(), {
    label: "Legend position",
    group: "appearance",
    widget: "segmented",
  }),
  fetchUrl: ui(z.string().optional(), {
    label: "Data source",
    group: "data",
    widget: "dataSource",
    // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- Published BlockOptionUi property controls source compatibility and cannot be renamed.
    responseShape: "series",
    periodOption: "periodScope",
  }),
  fetchUrlMethod: ui(z.nativeEnum(HttpMethod).optional(), {
    label: "HTTP method",
    group: "advanced",
    widget: "select",
  }),
  periodScope: ui(z.string().optional(), {
    label: "Period scope",
    group: "advanced",
  }),
  realtimeTopic: blockRealtimeTopicOption(),
  rawOptions: ui(z.array(keyValueSchema).optional(), {
    label: "Raw chart options",
    group: "advanced",
    widget: "json",
  }),
  rawCss: ui(z.array(keyValueSchema).optional(), {
    label: "Raw CSS",
    group: "advanced",
    widget: "json",
  }),
};

export const xyChartOptions = {
  ...baseChartOptions,
  showGrid: ui(z.boolean().default(true), {
    label: "Show grid",
    group: "appearance",
    widget: "switch",
  }),
  staticDataset: ui(z.array(chartSeriesSchema).optional(), {
    label: "Static series",
    group: "advanced",
    widget: "json",
  }),
  yRange: ui(yRangeSchema.optional(), {
    label: "Y range",
    group: "appearance",
  }),
  comparisonStyle: ui(z.enum(COMPARISON_STYLES).optional(), {
    label: "Comparison style",
    group: "appearance",
    widget: "segmented",
  }),
  smooth: ui(z.boolean().default(true), {
    label: "Smooth",
    group: "appearance",
    widget: "switch",
  }),
  curve: ui(z.enum(CHART_CURVES).optional(), {
    label: "Curve",
    group: "appearance",
    widget: "segmented",
  }),
  annotations: ui(z.array(annotationSchema).optional(), {
    label: "Reference lines",
    group: "appearance",
    widget: "json",
    advanced: true,
  }),
  syncGroup: ui(
    z
      .string()
      .optional()
      .describe("Charts sharing a group share crosshair and tooltip."),
    { label: "Sync group", group: "behavior", advanced: true },
  ),
  xaxisType: ui(z.enum(X_AXIS_TYPES).optional(), {
    label: "X axis type",
    group: "appearance",
    widget: "segmented",
  }),
  xAxis: ui(xAxisSchema.optional(), {
    label: "X axis",
    group: "appearance",
    advanced: true,
  }),
};

export const circularChartOptions = {
  ...baseChartOptions,
  staticDataset: ui(z.array(donutRecordSchema).optional(), {
    label: "Static values",
    group: "advanced",
    widget: "json",
  }),
};

export const fillOpacityOption = () =>
  ui(z.number().optional(), {
    label: "Fill opacity",
    group: "appearance",
    widget: "range",
    min: 0,
    max: 1,
    step: 0.05,
  });

export const stackedOption = () =>
  ui(z.boolean().optional(), {
    label: "Stacked",
    group: "appearance",
    widget: "switch",
  });

export const roundedCornersOption = () =>
  ui(z.boolean().default(true), {
    label: "Rounded corners",
    group: "appearance",
    widget: "switch",
  });
