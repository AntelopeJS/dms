import type { BlockText } from "#dms-core/app/types/composed-text";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import type { MoneyUnit } from "../../../../dms-core/app/utils/money";

/** Serializable X-axis settings, matching the DMS server contract. */
export interface ChartXAxis {
  /** Requested intervals; ignored by ApexCharts on datetime axes. */
  tickAmount?: number;
  /** Label rotation in degrees. */
  rotate?: number;
  /** Suppress overlapping labels. */
  hideOverlappingLabels?: boolean;
  /** ApexCharts datetime tokens, for example "dd MMM". */
  datetimeFormat?: string;
}

/** Vue-only formatter; timestamp is supplied by ApexCharts for datetime labels. */
export type ChartXAxisFormatter = (value: string, timestamp?: number) => string;

export const CHART_TYPES = [
  "line",
  "area",
  "rangeArea",
  "bar",
  "column",
  "scatter",
  "donut",
  "pie",
  "mixed",
  "radar",
  "radialBar",
  "heatmap",
  "candlestick",
] as const;

export type ChartType = (typeof CHART_TYPES)[number];

export const CIRCULAR_CHART_TYPES: ChartType[] = ["donut", "pie", "radialBar"];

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
  type?: ChartType;
  color?: string;
  /** Stroke width in pixels; overrides chart and comparison defaults. */
  strokeWidth?: number;
  /** Dash length in pixels; zero draws a solid stroke. Overrides comparison defaults. */
  strokeDashArray?: number;
}

export type ChartCurve = "smooth" | "straight" | "stepline";

/** Mirror of `ChartLegendPosition`: where a chart draws its legend. */
export type ChartLegendPosition = "top" | "bottom";

/** Opt-in expansion of native Y bounds to include annotation lines and bands. */
export interface ChartAutoYRange {
  /** Outward fraction of each bound's magnitude (or 1 at zero). Defaults to 0.08. */
  padding?: number;
}

export interface ChartAnnotation {
  y: number;
  y2?: number;
  label?: string;
  color?: string;
  dashed?: boolean;
}

export interface DonutRecord {
  label: string;
  value: number;
}

export interface ChartCardResponse {
  /** Absent when the query measured no group; the card shows no figure. */
  value?: number;
  delta?: number;
  previousValue?: number;
  /** Named series, or one point per group, which the card draws as one series named after its title. */
  series: ChartSeries[] | ChartGroupPoint[];
  comparisonSeries?: ChartSeries[];
}

export interface KpiCardResponse {
  /** Absent when the query measured no group; the card shows no figure. */
  value?: number;
  delta?: number;
  previousValue?: number;
  sparkline?: number[];
  /** Shown in place of the description and the comparison label when non-empty. */
  caption?: string;
}

export interface TopListItem {
  id: string | number;
  /** A literal, a `$`-prefixed i18n key, or a composed text. */
  title: BlockText;
  description?: BlockText;
  value: number;
  /** The value as written, in place of the formatted one. */
  valueLabel?: BlockText;
  delta?: number | null;
  sparkline?: number[];
  icon?: string;
  avatar?: { src: string; alt?: string };
  to?: string;
}

export interface TopListCardResponse {
  items: TopListItem[];
}

/** One measured group, as a data source of shape `series` answers it. */
export interface ChartGroupPoint {
  x: string | number;
  y: number | null;
}

/**
 * What a bare chart's data source answers: one point per group, the shape the
 * block registry declares as `series`, or named series.
 */
export interface ChartResponse {
  series: ChartSeries[] | ChartGroupPoint[];
}

export type ValueFormat = "number" | "currency" | "percent" | "compact";

/** Fixed fraction digits, or Intl defaults; omitted uses the format's default fraction digits. */
export type ValuePrecision = number | "native";

export type ComparisonStyle = "dashed" | "solid" | "dimmed";

export type UiColor =
  | "primary"
  | "secondary"
  | "success"
  | "info"
  | "warning"
  | "error"
  | "neutral";

export const NESTED_CHART_INJECT_KEY = Symbol("DmsChartCardNested");

export interface NestedChartContext {
  /** The card's series as a category axis draws them: each group key a label. */
  cardSeries: ChartSeries[];
  /** The card's series for the axis type of the chart that draws them. */
  cardSeriesOn?: (
    xaxisType: "category" | "datetime" | "numeric",
  ) => ChartSeries[];
  cardComparisonSeries: ChartSeries[];
  isLoading: boolean;
  hideLegend?: boolean;
  valueFormat?: ValueFormat;
  currencyCode?: string;
  /** How a `"currency"` value is stored: minor units unless `"major"`. */
  unit?: MoneyUnit;
  valuePrecision?: ValuePrecision;
}

/** Shared data-source and value-formatting props of figure cards (ChartCard, KpiCard, TopListCard). */
export interface FigureCardProps extends DefaultComponentProps {
  fetchUrl?: string;
  fetchUrlMethod?: string;
  periodScope?: string;
  /** Topics whose events make the card read `fetchUrl` again. */
  realtimeTopic?: string | string[];
  valueFormat?: ValueFormat;
  /** ISO 4217 code of an amount; defaults to the project's currency. */
  currencyCode?: string;
  /** How an amount is stored with `valueFormat: "currency"`: minor units unless `"major"`. */
  unit?: MoneyUnit;
  valuePrecision?: ValuePrecision;
}
