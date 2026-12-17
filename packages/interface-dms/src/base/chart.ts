import { ComponentBuilder } from "../component";
import type { AxeOrientation, BaseComponentProps, EnumOption } from "./types";
import type { HttpMethod } from "./types/http";
import { ChartType } from "./chart-type";
import { CHART_COMPONENT_NAME, CHART_META_BY_TYPE } from "./internal/chart";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";

export { ChartType } from "./chart-type";

export namespace ChartEvents {
  export const SEGMENT_CLICK = "DmsComponent.Chart.SegmentClick";
  export const POINT_CLICK = "DmsComponent.Chart.PointClick";
}

export type ColorName =
  | "primary"
  | "secondary"
  | "success"
  | "info"
  | "warning"
  | "error"
  | "neutral"
  | "accent";

/** Available steps in the existing Nuxt UI color scales. */
export type ChartColorShade =
  | 50
  | 100
  | 200
  | 300
  | 400
  | 500
  | 600
  | 700
  | 800
  | 900
  | 950;

/** A semantic Nuxt UI scale and shade; accent aliases primary. */
export type ChartColorToken = `${ColorName}-${ChartColorShade}`;

/** A globally defined CSS custom property, bare or wrapped in var(). */
export type ChartCssColor = `--${string}` | `var(--${string})`;

export type ChartColorValue =
  | ColorName
  | ChartColorToken
  | ChartCssColor
  | `#${string}`
  | `rgb${string}`
  | `hsl${string}`;

export type ChartColor = ChartColorValue | ChartColorValue[];

export type ComparisonStyle = "dashed" | "solid" | "dimmed";

/** Where a chart draws the legend naming its series. */
export const CHART_LEGEND_POSITIONS = ["top", "bottom"] as const;
export type ChartLegendPosition = (typeof CHART_LEGEND_POSITIONS)[number];

/** How a card or chart renders a numeric value. */
export const VALUE_FORMATS = [
  "number",
  "currency",
  "percent",
  "compact",
] as const;
export type ValueFormat = (typeof VALUE_FORMATS)[number];

/** Fixed fraction digits, or Intl defaults (including native currency digits). Omit for the format's default: whole currency amounts, at most one fraction digit for percent and compact, Intl defaults otherwise. */
export type ValuePrecision = number | "native";

export interface KeyValuePair {
  key: string;
  value: string;
}

export interface ChartSeriesPoint {
  x: string | number | Date;
  y: number | null;
  label?: string;
}

export interface ChartCandlePoint {
  x: string | number | Date;
  y: [number, number, number, number];
}

export interface ChartRangePoint {
  x: string | number | Date;
  y: [number, number];
}

export interface ChartSeries {
  name: string;
  data: Array<ChartSeriesPoint | ChartCandlePoint | ChartRangePoint | number>;
  type?: EnumOption<ChartType>;
  color?: ChartColorValue;
  /**
   * Stroke width in pixels; overrides the chart's `strokeWidth`, the
   * comparison defaults and the design system's line width.
   */
  strokeWidth?: number;
  /** Dash length in pixels; zero draws a solid stroke. Overrides comparison defaults. */
  strokeDashArray?: number;
}

export type ChartCurve = "smooth" | "straight" | "stepline";

/** Opt-in expansion of native Y bounds to include annotation lines and bands. */
export interface ChartAutoYRange {
  /** Outward fraction of each bound's magnitude (or 1 at zero). Defaults to 0.08. */
  padding?: number;
}

/** Serializable X-axis presentation; functions belong to the Vue component only. */
export interface ChartXAxis {
  /** Requested intervals, not labels; ApexCharts ignores this for datetime axes. */
  tickAmount?: number;
  /** Label rotation in degrees. */
  rotate?: number;
  /** Let ApexCharts suppress overlapping labels. */
  hideOverlappingLabels?: boolean;
  /** ApexCharts datetime tokens, for example "dd MMM"; datetime axes only. */
  datetimeFormat?: string;
}

export interface ChartAnnotation {
  y: number;
  y2?: number;
  label?: string;
  color?: ChartColorValue;
  dashed?: boolean;
}

export interface DonutRecord {
  label: string;
  value: number;
}

interface BaseChartProps extends BaseComponentProps {
  title?: string;
  description?: string;
  color?: ChartColor;
  height?: string;
  width?: number;
  showTooltip?: boolean;
  showLegend?: boolean;
  /**
   * Where the legend sits: `top` (right-aligned above the plot, the default
   * of the axis charts) or `bottom` (the default of the donut, pie, radial
   * and radar charts). Drawn in the dashboard's colours and type, like the
   * tooltip.
   */
  legendPosition?: ChartLegendPosition;
  /**
   * Where the data is read from. `{{params.X}}` and `{{query.X}}` name the
   * page URL, as in `BlockItemsSource.fetchUrl`.
   */
  fetchUrl?: string;
  fetchUrlMethod?: EnumOption<HttpMethod>;
  periodScope?: string;
  realtimeTopic?: string | string[];
  /**
   * Raw ApexCharts options, applied last. A plain key (`markers`) replaces
   * that whole section; a dotted key (`markers.size`) sets one option inside
   * it. Values are parsed as JSON when they can be.
   */
  rawOptions?: KeyValuePair[];
  rawCss?: KeyValuePair[];
}

/** Fixed bounds for a chart's value axis. */
export interface YRange {
  min: number;
  max: number;
}

interface XYChartProps extends BaseChartProps {
  /**
   * Draws the horizontal grid lines, in the design system's grid style. `false`
   * hides them whatever the design system says; `true`, the default, takes its
   * style, which can be no grid.
   */
  showGrid?: boolean;
  staticDataset?: ChartSeries[];
  yRange?: YRange;
  /**
   * Includes annotations in native Y bounds, padded and rounded to a round
   * step; explicit yRange takes precedence.
   */
  autoYRange?: ChartAutoYRange;
  comparisonStyle?: ComparisonStyle;
  smooth?: boolean;
  /**
   * Line interpolation, honoured by the line, area, rangeArea and mixed
   * types. Takes precedence over `smooth` when both are set.
   */
  curve?: ChartCurve;
  /**
   * Horizontal reference lines drawn on the Y axis — a spend cap, a max
   * bound, a volume capacity. Set `y2` to shade a band instead of a line.
   */
  annotations?: ChartAnnotation[];
  /**
   * Charts sharing a group name share their crosshair and tooltip position,
   * which turns a grid of metrics into one readable timeline.
   */
  syncGroup?: string;
  xaxisType?: "category" | "datetime" | "numeric";
  /** Typed X-axis settings, applied before rawOptions. */
  xAxis?: ChartXAxis;
}

export interface LineChartProps extends XYChartProps {
  type: ChartType.LINE;
  /**
   * Line width in pixels. A width wins over the design system's line width,
   * which a line draws at otherwise.
   */
  strokeWidth?: number;
}

export interface AreaChartProps extends XYChartProps {
  type: ChartType.AREA;
  fillOpacity?: number;
  stacked?: boolean;
}

export interface RangeAreaChartProps extends XYChartProps {
  type: ChartType.RANGE_AREA;
  fillOpacity?: number;
}

export interface BarChartProps extends XYChartProps {
  type: ChartType.BAR;
  stacked?: boolean;
  barWidth?: number;
  /**
   * Rounds the bars' ends with the design system's bar radius, which is true
   * by default. `false` draws square ends whatever the design system says.
   */
  roundedCorners?: boolean;
  orientation?: EnumOption<AxeOrientation>;
}

export interface ColumnChartProps extends XYChartProps {
  type: ChartType.COLUMN;
  stacked?: boolean;
  columnWidth?: number;
  /**
   * Rounds the columns' tops with the design system's bar radius, which is
   * true by default. `false` draws square tops whatever the design system says.
   */
  roundedCorners?: boolean;
}

export interface ScatterChartProps extends XYChartProps {
  type: ChartType.SCATTER;
  /** Point diameter in pixels; points are drawn at 6 px without it. */
  pointSize?: number;
  /** Label each point with its `label`, or its value when it has none. */
  showLabels?: boolean;
}

export interface MixedChartSeriesDef {
  name: string;
  type:
    | ChartType.LINE
    | ChartType.AREA
    | ChartType.COLUMN
    | ChartType.RANGE_AREA;
  color?: ChartColorValue;
}

export interface MixedChartProps extends XYChartProps {
  type: ChartType.MIXED;
  seriesDefs?: MixedChartSeriesDef[];
}

export interface RadarChartProps extends XYChartProps {
  type: ChartType.RADAR;
  fillOpacity?: number;
}

export interface CandlestickChartProps extends XYChartProps {
  type: ChartType.CANDLESTICK;
}

export interface CircularChartProps extends BaseChartProps {
  staticDataset?: DonutRecord[];
}

export interface DonutChartProps extends CircularChartProps {
  type: ChartType.DONUT;
  centralLabel?: string;
  centralSubLabel?: string;
  /**
   * Ring thickness in percent of the radius. A value wins over the design
   * system's donut thickness, which the ring takes otherwise (24 in the DMS
   * default). Slices carry their percent label from 35 up; a thinner ring
   * cannot hold the text.
   */
  arcWidth?: number;
}

export interface PieChartProps extends CircularChartProps {
  type: ChartType.PIE;
}

export interface RadialBarChartProps extends CircularChartProps {
  type: ChartType.RADIAL_BAR;
  hollowSize?: string;
  showTotal?: boolean;
}

export interface HeatmapChartProps extends BaseChartProps {
  type: ChartType.HEATMAP;
  staticDataset?: ChartSeries[];
  shadeIntensity?: number;
  distributed?: boolean;
}

export type AnyChartProps =
  | LineChartProps
  | AreaChartProps
  | RangeAreaChartProps
  | BarChartProps
  | ColumnChartProps
  | ScatterChartProps
  | MixedChartProps
  | RadarChartProps
  | CandlestickChartProps
  | DonutChartProps
  | PieChartProps
  | RadialBarChartProps
  | HeatmapChartProps;

/**
 * `options` is optional because a page is written as it is built: the editor
 * places a block before anything is configured, and writes that as the bare
 * call `ChartLine()`. A page under construction has to compile — it is typechecked
 * on every edit — so a block with nothing set yet has to be a legal call.
 */
function createChartBuilder<TType extends ChartType>(type: TType) {
  return <TProps extends Extract<AnyChartProps, { type: TType }>>(
    options?: Omit<TProps, "type"> | TProps,
  ): ComponentBuilder<TProps> => {
    const meta = CHART_META_BY_TYPE[type];
    // SAFETY: merged is a TProps exactly when it holds every field TProps requires. `type` is set here to the one literal TProps carries; options, typed `Omit<TProps, "type">` or TProps, hold the rest when given. Without options, merged holds only `type`, which is enough for every member of AnyChartProps, none of which requires another field, but not for a TProps a caller extends with a further required field.
    const merged = { ...options, type } as TProps;
    const builder = new ComponentBuilder<TProps>(CHART_COMPONENT_NAME)
      .options(merged)
      .meta({
        name: merged.title || meta.name,
        icon: meta.icon,
      });
    return attachRealtimeTopicsHook(builder, merged.realtimeTopic);
  };
}

/**
 * A line chart block.
 *
 * @docsApi
 */
export const ChartLine = createChartBuilder(ChartType.LINE);
/**
 * A area chart block.
 *
 * @docsApi
 */
export const ChartArea = createChartBuilder(ChartType.AREA);
/**
 * A range area chart block.
 *
 * @docsApi
 */
export const ChartRangeArea = createChartBuilder(ChartType.RANGE_AREA);
/**
 * A bar chart block.
 *
 * @docsApi
 */
export const ChartBar = createChartBuilder(ChartType.BAR);
/**
 * A column chart block.
 *
 * @docsApi
 */
export const ChartColumn = createChartBuilder(ChartType.COLUMN);
/**
 * A scatter chart block.
 *
 * @docsApi
 */
export const ChartScatter = createChartBuilder(ChartType.SCATTER);
/**
 * A donut chart block.
 *
 * @docsApi
 */
export const ChartDonut = createChartBuilder(ChartType.DONUT);
/**
 * A pie chart block.
 *
 * @docsApi
 */
export const ChartPie = createChartBuilder(ChartType.PIE);
/**
 * A mixed chart block.
 *
 * @docsApi
 */
export const ChartMixed = createChartBuilder(ChartType.MIXED);
/**
 * A radar chart block.
 *
 * @docsApi
 */
export const ChartRadar = createChartBuilder(ChartType.RADAR);
/**
 * A radial bar chart block.
 *
 * @docsApi
 */
export const ChartRadialBar = createChartBuilder(ChartType.RADIAL_BAR);
/**
 * A heatmap chart block.
 *
 * @docsApi
 */
export const ChartHeatmap = createChartBuilder(ChartType.HEATMAP);
/**
 * A candlestick chart block.
 *
 * @docsApi
 */
export const ChartCandlestick = createChartBuilder(ChartType.CANDLESTICK);
