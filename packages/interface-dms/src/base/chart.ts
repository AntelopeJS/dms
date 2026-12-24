import { ComponentBuilder } from "../component";
import type { AxeOrientation, BaseComponentProps, EnumOption } from "./types";
import type { HttpMethod } from "./types/http";
import { ChartType } from "./chart-type";
import { CHART_COMPONENT_NAME, CHART_META_BY_TYPE } from "./internal/chart";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";
import type { ChartColorValue, ChartColor } from "./chart-color";

export type * from "./chart-color";

export { ChartType } from "./chart-type";

/**
 * The events a chart sends when a reader clicks its data, for the
 * `watchActions` of another block. Each carries
 * `{ dataPointIndex, seriesIndex, value, values?, seriesName, label? }`. On a
 * range area or a candlestick, `value` is `null` and `values` holds the bounds
 * or prices of the point.
 */
export namespace ChartEvents {
  /** Sent by the donut, pie and radial bar charts. */
  export const SEGMENT_CLICK = "DmsComponent.Chart.SegmentClick";
  /**
   * Sent by every other chart type except a radar. A line, an area and a range
   * area send it only when `rawOptions` sets `markers.size`,
   * `tooltip.shared: false` and `tooltip.intersect: true`.
   */
  export const POINT_CLICK = "DmsComponent.Chart.PointClick";
}

/**
 * How a chart sets the comparison series of its `ChartCard` apart: `dashed`
 * breaks the line, `dimmed` draws the series at 40% opacity, `solid` leaves the
 * line unbroken.
 */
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
/**
 * `number` writes 48,210.5, `currency` an amount (€48,210), `percent` a value
 * already in percent (12.5 reads 12.5%), and `compact` a short number (48.2K).
 */
export type ValueFormat = (typeof VALUE_FORMATS)[number];

/** Fixed fraction digits, or Intl defaults (including native currency digits). Omit for the format's default: whole currency amounts, at most one fraction digit for percent and compact, Intl defaults otherwise. */
export type ValuePrecision = number | "native";

/** One entry of a chart's `rawOptions`. */
export interface KeyValuePair {
  /**
   * A section of the ApexCharts options (`markers`) or a dotted path in one
   * (`markers.size`).
   */
  key: string;
  /** Read as JSON when it parses, else as the text itself. */
  value: string;
}

/** One point of a series that has a single value per X. */
export interface ChartSeriesPoint {
  /**
   * A category, a date or a number, as the chart's `xaxisType` says. A
   * `$`-prefixed i18n key is translated.
   */
  x: string | number | Date;
  /** `null` leaves a gap in the series. */
  y: number | null;
  /**
   * Text a scatter chart writes on the point with `showLabels`, and the click
   * event carries. It names the slice when a circular chart draws the series. A
   * `$`-prefixed i18n key is translated.
   */
  label?: string;
}

/** One candle of a `ChartCandlestick`. */
export interface ChartCandlePoint {
  /**
   * A category, a date or a number, as the chart's `xaxisType` says. A
   * `$`-prefixed i18n key is translated.
   */
  x: string | number | Date;
  /** Open, high, low and close, in this order. */
  y: [number, number, number, number];
}

/** One step of the band a `ChartRangeArea` fills. */
export interface ChartRangePoint {
  /**
   * A category, a date or a number, as the chart's `xaxisType` says. A
   * `$`-prefixed i18n key is translated.
   */
  x: string | number | Date;
  /** The low bound, then the high bound. */
  y: [number, number];
}

/** One line, set of bars or heatmap row of a chart. */
export interface ChartSeries {
  /**
   * Shown in the legend and the tooltip. A `$`-prefixed i18n key is translated.
   */
  name: string;
  /**
   * A bare number is a value without an X, placed by its position in the list.
   */
  data: Array<ChartSeriesPoint | ChartCandlePoint | ChartRangePoint | number>;
  /**
   * How a `ChartMixed` draws this series, unless its `seriesDefs` covers it.
   */
  type?: EnumOption<ChartType>;
  /** Wins over the colour the chart's `color` gives the series. */
  color?: ChartColorValue;
  /**
   * Stroke width in pixels; overrides the chart's `strokeWidth`, the
   * comparison defaults and the design system's line width.
   */
  strokeWidth?: number;
  /** Dash length in pixels; zero draws a solid stroke. Overrides comparison defaults. */
  strokeDashArray?: number;
}

/**
 * How a line joins its points: a `smooth` curve, `straight` segments, or the
 * steps of a `stepline`.
 */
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

/** A horizontal reference line, or a shaded band, on the value axis. */
export interface ChartAnnotation {
  /** Value the line sits at, or one edge of the band. */
  y: number;
  /** The other edge of the band. Without it, the annotation is a line. */
  y2?: number;
  /**
   * Text at the right end of the line, shown as written: a `$` key is not
   * translated.
   */
  label?: string;
  /** Defaults to `primary`. */
  color?: ChartColorValue;
  /** Defaults to `true`; `false` draws a solid line. */
  dashed?: boolean;
}

/** One slice of a donut or a pie, or one ring of a radial bar chart. */
export interface DonutRecord {
  /**
   * Names the slice in the legend and the click event. A `$`-prefixed i18n key
   * is translated.
   */
  label: string;
  /**
   * A donut and a pie draw its share of the total. A radial bar draws it as a
   * percentage, from 0 to 100.
   */
  value: number;
}

/**
 * What every chart takes. Its `fetchUrl` answers `{ series }`: a list of
 * `ChartSeries`, or one `{ x, y }` point per group, drawn as one series named
 * after the title.
 */
interface BaseChartProps extends BaseComponentProps {
  /**
   * Heading above the chart, and the block's name. A `$`-prefixed i18n key is
   * translated. Inside a `ChartCard`, the title of the card shows instead.
   */
  title?: string;
  /** Line under the title. Not shown inside a `ChartCard`. */
  description?: string;
  /** Defaults to the chart colours of the design system. */
  color?: ChartColor;
  /**
   * Height in pixels, such as `"320px"`, the default. Only the digits are read,
   * so `"20rem"` draws 20 pixels.
   */
  height?: string;
  /**
   * The frontend does not read it. A chart takes the width of its container.
   */
  width?: number;
  /** Shows the values under the pointer. Defaults to `true`. */
  showTooltip?: boolean;
  /**
   * Defaults to `true`. Inside a `ChartCard`, the legend also needs the card's
   * `showSeriesLegend`.
   */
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
  /** Defaults to `GET`. */
  fetchUrlMethod?: EnumOption<HttpMethod>;
  /**
   * Id of the `PeriodSelector` the chart follows. `fetchUrl` is requested with
   * its period, and again on each change.
   */
  periodScope?: string;
  /**
   * Topics the backend publishes on (`PublishMessage`) when the data moves: the
   * chart reads `fetchUrl` again on each event, keeping what it shows, through
   * the page's `live` gate. The page registers them.
   */
  realtimeTopic?: string | string[];
  /**
   * Raw ApexCharts options, applied last. A plain key (`markers`) replaces
   * that whole section; a dotted key (`markers.size`) sets one option inside
   * it. Values are parsed as JSON when they can be.
   */
  rawOptions?: KeyValuePair[];
  /** The frontend does not read it. */
  rawCss?: KeyValuePair[];
}

/** Fixed bounds for a chart's value axis. */
export interface YRange {
  min: number;
  max: number;
}

/** What the charts drawn on an X and a Y axis share. */
interface XYChartProps extends BaseChartProps {
  /**
   * Draws the horizontal grid lines, in the design system's grid style. `false`
   * hides them whatever the design system says; `true`, the default, takes its
   * style, which can be no grid.
   */
  showGrid?: boolean;
  /** Shown when `fetchUrl` is not set or answers no data. */
  staticDataset?: ChartSeries[];
  /** Wins over `autoYRange`. Without either, the axis follows the data. */
  yRange?: YRange;
  /**
   * Includes annotations in native Y bounds, padded and rounded to a round
   * step; explicit yRange takes precedence.
   */
  autoYRange?: ChartAutoYRange;
  /**
   * Defaults to `dashed`. Only a chart inside a `ChartCard` has a comparison
   * series.
   */
  comparisonStyle?: ComparisonStyle;
  /**
   * Curves the line between its points. Defaults to `true`; `false` draws
   * straight segments.
   */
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
  /**
   * How the X values are read. Defaults to `category`, which a horizontal
   * `ChartBar` always uses.
   */
  xaxisType?: "category" | "datetime" | "numeric";
  /** Typed X-axis settings, applied before rawOptions. */
  xAxis?: ChartXAxis;
}

/** The options `ChartLine` takes. */
export interface LineChartProps extends XYChartProps {
  type: ChartType.LINE;
  /**
   * Line width in pixels. A width wins over the design system's line width,
   * which a line draws at otherwise.
   */
  strokeWidth?: number;
}

/** The options `ChartArea` takes. */
export interface AreaChartProps extends XYChartProps {
  type: ChartType.AREA;
  /**
   * Opacity of the fill at the line, from 0 to 1; it fades to 0 at the bottom.
   * Defaults to 0.26.
   */
  fillOpacity?: number;
  /**
   * Draws each series on top of the one before, so the top line reads their
   * total. Defaults to `false`.
   */
  stacked?: boolean;
}

/** The options `ChartRangeArea` takes. */
export interface RangeAreaChartProps extends XYChartProps {
  type: ChartType.RANGE_AREA;
  /** Opacity of the band, from 0 to 1. Defaults to 0.28. */
  fillOpacity?: number;
}

/** The options `ChartBar` takes. */
export interface BarChartProps extends XYChartProps {
  type: ChartType.BAR;
  /**
   * Draws the series of a category end to end in one bar, instead of side by
   * side. Defaults to `false`.
   */
  stacked?: boolean;
  /**
   * Thickness of a bar in pixels. Defaults to 60% of the room its category has.
   */
  barWidth?: number;
  /**
   * Whether the bars' ends are rounded. `true`, the default, rounds them with
   * the design system's bar radius; `false` draws square ends.
   */
  roundedCorners?: boolean;
  /**
   * Defaults to `horizontal`. `vertical` draws upright bars, as `ChartColumn`
   * does.
   */
  orientation?: EnumOption<AxeOrientation>;
}

/** The options `ChartColumn` takes. */
export interface ColumnChartProps extends XYChartProps {
  type: ChartType.COLUMN;
  /**
   * Draws the series of a category on top of each other in one column, instead
   * of side by side. Defaults to `false`.
   */
  stacked?: boolean;
  /**
   * Width of a column in pixels. Defaults to 60% of the room its category has.
   */
  columnWidth?: number;
  /**
   * Whether the columns' tops are rounded. `true`, the default, rounds them
   * with the design system's bar radius; `false` draws square tops.
   */
  roundedCorners?: boolean;
}

/** The options `ChartScatter` takes. */
export interface ScatterChartProps extends XYChartProps {
  type: ChartType.SCATTER;
  /** Point diameter in pixels; points are drawn at 6 px without it. */
  pointSize?: number;
  /** Label each point with its `label`, or its value when it has none. */
  showLabels?: boolean;
}

/** How a `ChartMixed` draws one series of its data. */
export interface MixedChartSeriesDef {
  /** Used when the series of the data has an empty name. */
  name: string;
  /** Wins over the `type` of the series. */
  type:
    | ChartType.LINE
    | ChartType.AREA
    | ChartType.COLUMN
    | ChartType.RANGE_AREA;
  /** Used when the series of the data sets no `color`. */
  color?: ChartColorValue;
}

/** The options `ChartMixed` takes. */
export interface MixedChartProps extends XYChartProps {
  type: ChartType.MIXED;
  /**
   * Matched to the series of the data by position; the last one also covers
   * every series after it. Without it, each series is drawn as its own `type`.
   */
  seriesDefs?: MixedChartSeriesDef[];
}

/** The options `ChartRadar` takes. */
export interface RadarChartProps extends XYChartProps {
  type: ChartType.RADAR;
  /** Opacity of the filled shape, from 0 to 1. Defaults to 0.4. */
  fillOpacity?: number;
}

/**
 * The options `ChartCandlestick` takes. Its series hold `ChartCandlePoint`s.
 */
export interface CandlestickChartProps extends XYChartProps {
  type: ChartType.CANDLESTICK;
}

/**
 * What the donut, pie and radial bar charts share. They draw the first series
 * their data source answers, one slice per point.
 */
export interface CircularChartProps extends BaseChartProps {
  /** Shown when `fetchUrl` is not set or answers no data. */
  staticDataset?: DonutRecord[];
}

/** The options `ChartDonut` takes. */
export interface DonutChartProps extends CircularChartProps {
  type: ChartType.DONUT;
  /**
   * Large text in the middle of the ring, such as a total. The chart shows it
   * as written and computes nothing.
   */
  centralLabel?: string;
  /** Small text above `centralLabel`, shown as written. */
  centralSubLabel?: string;
  /**
   * Ring thickness in percent of the radius. A value wins over the design
   * system's donut thickness, which the ring takes otherwise (24 in the DMS
   * default). Slices carry their percent label from 35 up; a thinner ring
   * cannot hold the text.
   */
  arcWidth?: number;
}

/** The options `ChartPie` takes. */
export interface PieChartProps extends CircularChartProps {
  type: ChartType.PIE;
}

/** The options `ChartRadialBar` takes. */
export interface RadialBarChartProps extends CircularChartProps {
  type: ChartType.RADIAL_BAR;
  /** Size of the empty centre, as a percentage. Defaults to `"60%"`. */
  hollowSize?: string;
  /**
   * Writes the average of the rings in the centre, with all its decimals, under
   * the chart's `title` as written: a `$` key is not translated there.
   * Defaults to `false`.
   */
  showTotal?: boolean;
}

/** The options `ChartHeatmap` takes. Each series is a row. */
export interface HeatmapChartProps extends BaseChartProps {
  type: ChartType.HEATMAP;
  /** Shown when `fetchUrl` is not set or answers no data. */
  staticDataset?: ChartSeries[];
  /** How much the low values fade, from 0 to 1. Defaults to 0.6. */
  shadeIntensity?: number;
  /**
   * Shades each row between its own lowest and highest value, in place of one
   * colour scale for the whole chart. Defaults to `false`.
   */
  distributed?: boolean;
}

/** The options of every chart type, told apart by `type`. */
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
