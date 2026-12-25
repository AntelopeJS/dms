import { z } from "zod";
import { type BlockOptionsFor, narrowString, ui } from "../block-registry";
import {
  type ChartAnnotation,
  type ChartAutoYRange,
  type ChartColorValue,
  CHART_LEGEND_POSITIONS,
  type ChartSeries,
  ChartType,
  type DonutRecord,
  type MixedChartSeriesDef,
  type YRange,
} from "../chart";
import { blockRealtimeTopicOption } from "../display";
import { HttpMethod } from "../types/http";

const COMPARISON_STYLES = ["dashed", "solid", "dimmed"] as const;
const CHART_CURVES = ["smooth", "straight", "stepline"] as const;
const X_AXIS_TYPES = ["category", "datetime", "numeric"] as const;

const keyValueSchema = z.object({ key: z.string(), value: z.string() });

const yRangeSchema = z.object({
  min: z.number(),
  max: z.number(),
}) satisfies BlockOptionsFor<YRange>;

const autoYRangeSchema = z.object({
  padding: z
    .number()
    .optional()
    .describe(
      "Room left beyond each bound, as a fraction of its value; 0.08 when left out.",
    ),
}) satisfies BlockOptionsFor<ChartAutoYRange>;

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
  tickAmount: z
    .number()
    .optional()
    .describe(
      "How many intervals to aim for on the axis; ignored on a datetime axis.",
    ),
  rotate: z.number().optional().describe("Rotation of the labels, in degrees."),
  hideOverlappingLabels: z
    .boolean()
    .optional()
    .describe("Hides the labels that would overlap."),
  datetimeFormat: z
    .string()
    .optional()
    .describe(
      'ApexCharts datetime tokens, for example "dd MMM". Applies to a datetime X axis (`xaxisType: "datetime"`) on a vertical chart; a horizontal ChartBar always uses a category axis.',
    ),
});

/**
 * One series of a chart option holding data.
 *
 * @internal
 */
export const chartSeriesSchema = z.object({
  name: z.string(),
  data: z.array(chartPointSchema),
  type: z.nativeEnum(ChartType).optional(),
  color: narrowString<ChartColorValue>().optional(),
}) satisfies BlockOptionsFor<ChartSeries>;

const strokedSeriesSchema = chartSeriesSchema.extend({
  strokeWidth: z
    .number()
    .optional()
    .describe("Line width of this series in pixels."),
  strokeDashArray: z
    .number()
    .optional()
    .describe("Dash length of this series in pixels; zero draws it solid."),
}) satisfies BlockOptionsFor<ChartSeries>;

const donutRecordSchema = z.object({
  label: z.string(),
  value: z.number(),
}) satisfies BlockOptionsFor<DonutRecord>;

const annotationSchema = z.object({
  y: z.number().describe("Value the line sits at."),
  y2: z
    .number()
    .optional()
    .describe(
      "Shades the band between `y` and this value instead of drawing a line.",
    ),
  label: z.string().optional(),
  color: narrowString<ChartColorValue>().optional(),
  dashed: z
    .boolean()
    .optional()
    .describe("Dashed when left out; `false` draws a solid line."),
}) satisfies BlockOptionsFor<ChartAnnotation>;

/**
 * One entry of a mixed chart's `seriesDefs`.
 *
 * @internal
 */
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

/**
 * The options every chart takes.
 *
 * @internal
 */
export const baseChartOptions = {
  title: ui(
    z
      .string()
      .optional()
      .describe("Heading above the chart; not shown inside a chart card."),
    { label: "Title", group: "content" },
  ),
  description: ui(
    z
      .string()
      .optional()
      .describe("Line under the title; not shown inside a chart card."),
    {
      label: "Description",
      group: "content",
      widget: "textarea",
    },
  ),
  color: ui(
    z
      .union([
        narrowString<ChartColorValue>(),
        z.array(narrowString<ChartColorValue>()),
      ])
      .optional()
      .describe(
        "One colour for every series, or a list they take in order; the design system's chart colours when left out.",
      ),
    { label: "Colour", group: "appearance", widget: "color" },
  ),
  height: ui(
    z
      .string()
      .optional()
      .describe("Height in pixels, such as 320px, the default."),
    { label: "Height", group: "appearance" },
  ),
  showTooltip: ui(
    z.boolean().default(true).describe("Shows the values under the pointer."),
    {
      label: "Show tooltip",
      group: "appearance",
      widget: "switch",
    },
  ),
  showLegend: ui(
    z
      .boolean()
      .default(true)
      .describe(
        "Names the series beside the chart; in a chart card, the card's series legend must be on too.",
      ),
    {
      label: "Show legend",
      group: "appearance",
      widget: "switch",
    },
  ),
  legendPosition: ui(
    z
      .enum(CHART_LEGEND_POSITIONS)
      .optional()
      .describe(
        "Where the legend sits. Left out, below a donut, pie, radial or radar chart and above the others.",
      ),
    {
      label: "Legend position",
      group: "appearance",
      widget: "segmented",
    },
  ),
  fetchUrl: ui(
    z
      .string()
      .optional()
      .describe(
        "Where the chart reads its series from; in a chart card, the card's data source is read instead.",
      ),
    {
      label: "Data source",
      group: "data",
      widget: "dataSource",
      // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- Published BlockOptionUi property controls source compatibility and cannot be renamed.
      responseShape: "series",
      periodOption: "periodScope",
    },
  ),
  fetchUrlMethod: ui(
    z
      .nativeEnum(HttpMethod)
      .optional()
      .describe(
        "HTTP method of the request to the data source; GET when left out.",
      ),
    {
      label: "HTTP method",
      group: "advanced",
      widget: "select",
    },
  ),
  periodScope: ui(
    z
      .string()
      .optional()
      .describe("Id of the PeriodSelector driving this chart."),
    {
      label: "Period scope",
      group: "advanced",
    },
  ),
  realtimeTopic: blockRealtimeTopicOption(),
  rawOptions: ui(
    z
      .array(keyValueSchema)
      .optional()
      .describe(
        "ApexCharts options applied last, by section (`markers`) or path (`markers.size`), with JSON values.",
      ),
    {
      label: "Raw chart options",
      group: "advanced",
      widget: "json",
    },
  ),
};

/**
 * The `staticDataset` option of a chart drawn on an X and a Y axis.
 *
 * @internal
 */
export const staticSeriesOption = (series: typeof chartSeriesSchema) =>
  ui(
    z
      .array(series)
      .optional()
      .describe(
        "Series shown when no data source is set or it answers no data.",
      ),
    {
      label: "Static series",
      group: "advanced",
      widget: "json",
    },
  );

/**
 * The options of the charts drawn on an X and a Y axis.
 *
 * @internal
 */
export const xyChartOptions = {
  ...baseChartOptions,
  showGrid: ui(
    z
      .boolean()
      .default(true)
      .describe(
        "Draws the horizontal grid lines, in the style of the design system.",
      ),
    {
      label: "Show grid",
      group: "appearance",
      widget: "switch",
    },
  ),
  staticDataset: staticSeriesOption(strokedSeriesSchema),
  yRange: ui(
    yRangeSchema
      .optional()
      .describe(
        "Fixed lowest and highest values of the axis; follows the data when left out.",
      ),
    {
      label: "Y range",
      group: "appearance",
    },
  ),
  comparisonStyle: ui(
    z
      .enum(COMPARISON_STYLES)
      .optional()
      .describe(
        "How the comparison series of a chart card is drawn; dashed when left out.",
      ),
    {
      label: "Comparison style",
      group: "appearance",
      widget: "segmented",
    },
  ),
  smooth: ui(
    z
      .boolean()
      .default(true)
      .describe(
        "Curves the line between its points; off, it draws straight segments.",
      ),
    {
      label: "Smooth",
      group: "appearance",
      widget: "switch",
    },
  ),
  curve: ui(
    z
      .enum(CHART_CURVES)
      .optional()
      .describe(
        "How a line joins its points; wins over `smooth` when both are set.",
      ),
    {
      label: "Curve",
      group: "appearance",
      widget: "segmented",
    },
  ),
  annotations: ui(
    z
      .array(annotationSchema)
      .optional()
      .describe(
        "Horizontal lines or shaded bands marking a value, such as a limit or a target.",
      ),
    {
      label: "Reference lines",
      group: "appearance",
      widget: "json",
      advanced: true,
    },
  ),
  syncGroup: ui(
    z
      .string()
      .optional()
      .describe("Charts sharing a group share crosshair and tooltip."),
    { label: "Sync group", group: "behavior", advanced: true },
  ),
  xaxisType: ui(
    z
      .enum(X_AXIS_TYPES)
      .optional()
      .describe("How the X values are read; as categories when left out."),
    {
      label: "X axis type",
      group: "appearance",
      widget: "segmented",
    },
  ),
  xAxis: ui(
    xAxisSchema
      .optional()
      .describe("Ticks, label rotation and date format of the X axis."),
    {
      label: "X axis",
      group: "appearance",
      advanced: true,
    },
  ),
};

/**
 * The options of the donut, pie and radial bar charts.
 *
 * @internal
 */
export const circularChartOptions = {
  ...baseChartOptions,
  staticDataset: ui(
    z
      .array(donutRecordSchema)
      .optional()
      .describe(
        "Values shown when no data source is set or it answers no data.",
      ),
    {
      label: "Static values",
      group: "advanced",
      widget: "json",
    },
  ),
};

/**
 * The `fillOpacity` option of a filled chart.
 *
 * @internal
 */
export const fillOpacityOption = () =>
  ui(
    z
      .number()
      .optional()
      .describe("Opacity of the fill, from 0 (invisible) to 1."),
    {
      label: "Fill opacity",
      group: "appearance",
      widget: "range",
      min: 0,
      max: 1,
      step: 0.05,
    },
  );

/**
 * The `stacked` option of a chart whose series can stack.
 *
 * @internal
 */
export const stackedOption = () =>
  ui(
    z
      .boolean()
      .optional()
      .describe(
        "Stacks the series of a chart on top of each other; off when left out.",
      ),
    {
      label: "Stacked",
      group: "appearance",
      widget: "switch",
    },
  );

/**
 * The `roundedCorners` option of the bar and column charts.
 *
 * @internal
 */
export const roundedCornersOption = () =>
  ui(
    z
      .boolean()
      .default(true)
      .describe(
        "Rounds the ends of the bars with the design system's radius; off, they are square.",
      ),
    {
      label: "Rounded corners",
      group: "appearance",
      widget: "switch",
    },
  );

/**
 * The `autoYRange` option of a chart whose value axis can widen.
 *
 * @internal
 */
export const autoYRangeOption = () =>
  ui(
    autoYRangeSchema
      .optional()
      .describe(
        "Widens the axis to take in the reference lines, with round bounds; `yRange` wins over it.",
      ),
    {
      label: "Auto Y range",
      group: "appearance",
    },
  );
