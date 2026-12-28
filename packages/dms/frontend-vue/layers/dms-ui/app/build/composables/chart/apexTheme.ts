import type { ApexOptions } from "apexcharts";
import { isNumber } from "../../../../../dms-core/app/utils/type-check";
import { categoryLabelFormatter, isHorizontalBar } from "./apexCategoryFormat";
import { escapeChartText } from "../../../composables/chart/escapeChartText";
import { formatPlainAxisValue } from "../../../composables/chart/apexYRange";
import type { ApexTypeConfig } from "../../../composables/chart/apexTypeConfigs";
import type { ChartSeries, ChartType } from "../../../composables/chart/types";
import type { UseApexChartInput } from "../../../composables/chart/useApexChart.types";
import {
  readThemeBorder,
  readThemeDimmed,
  readThemeSurface,
} from "../../../composables/chart/useChartTheme";
import {
  readChartAtom,
  type ChartAtom,
  type ChartGridStyle,
} from "./chartAtom";

const GRID_PADDING = { left: 8, right: 8, top: 0, bottom: 0 };
const AXIS_LABEL_FONT_SIZE = "11px";
const AXIS_LABEL_FONT_WEIGHT = 500;
const LEGEND_FONT_SIZE = "12px";
const LEGEND_MARKER_SIZE = 4;
const LEGEND_ITEM_GAP = 8;
const DATA_LABEL_FONT_SIZE = "11px";
const DATA_LABEL_FONT_WEIGHT = 600;
const TOOLTIP_DATETIME_FORMAT = "dd MMM yyyy";
const HOVER_MARKER_SIZE = 5;
/** Grows a visible point on hover instead of setting a size below its own. */
const HOVER_POINT_SIZE_OFFSET = 2;
/** A scatter is nothing but its points, so it draws them without `pointSize`. */
const DEFAULT_POINT_SIZE = 6;
const POINT_MARKER_TYPES: ChartType[] = ["scatter"];
/** Half a data label's box and a gap: lifts the label off the point it names. */
const POINT_LABEL_CLEARANCE = 11;
const HALF = 2;
const HEAD_MARKER_SIZE = 5;
const DASHED_GRID_DASH_LENGTH = 4;
const HEAD_MARKER_TYPES: ChartType[] = ["line", "area"];
/** A radar draws its own polygon grid; the cartesian one would cross the card. */
const OWN_GRID_TYPES: ChartType[] = ["radar"];
const BOTTOM_LEGEND_TYPES: ChartType[] = ["radar"];

/**
 * What every section of an Apex config reads once per build: the theme's
 * colors and the design system's chart atom.
 */
export interface ApexThemeColors {
  muted: string;
  dimmed: string;
  border: string;
  surface: string;
  atom: ChartAtom;
}

/** Resolve the theme colors and the chart atom for one options build. */
export function readApexThemeColors(muted: string): ApexThemeColors {
  return {
    muted,
    dimmed: readThemeDimmed(),
    border: readThemeBorder(),
    surface: readThemeSurface(),
    atom: readChartAtom(),
  };
}

/** Axis label style (v2: Geist Mono 11px in the dimmed text tier). */
export function axisLabelStyle(color: string, theme: ApexThemeColors) {
  return {
    colors: color,
    fontSize: AXIS_LABEL_FONT_SIZE,
    fontFamily: theme.atom.font,
    fontWeight: AXIS_LABEL_FONT_WEIGHT,
  };
}

/**
 * Legend with small keys in the design system's marker shape, square until it
 * says otherwise. The host CSS rounds the element that holds the key.
 */
export function buildLegend(
  input: UseApexChartInput,
  isCircular: boolean,
  theme: ApexThemeColors,
): NonNullable<ApexOptions["legend"]> {
  const markers: NonNullable<NonNullable<ApexOptions["legend"]>["markers"]> = {
    size: LEGEND_MARKER_SIZE,
    strokeWidth: 0,
  };
  markers.shape = theme.atom.legendMarker;
  return {
    show: input.showLegend ?? true,
    position:
      input.legendPosition ??
      (isCircular || BOTTOM_LEGEND_TYPES.includes(input.type)
        ? "bottom"
        : "top"),
    horizontalAlign: "right",
    fontSize: LEGEND_FONT_SIZE,
    labels: { colors: theme.muted },
    markers,
    itemMargin: { horizontal: LEGEND_ITEM_GAP },
    formatter: (name: string) => escapeChartText(name),
  };
}

const GRID_DASH_LENGTHS: Readonly<Record<ChartGridStyle, number>> = {
  solid: 0,
  dashed: DASHED_GRID_DASH_LENGTH,
  none: 0,
};

/**
 * Horizontal grid lines (v2 `showGrid`), drawn in the design system's grid
 * style. `showGrid: false` hides them whatever the design system says.
 */
export function buildGrid(
  input: UseApexChartInput,
  isCircular: boolean,
  theme: ApexThemeColors,
): NonNullable<ApexOptions["grid"]> {
  const style = theme.atom.gridStyle;
  return {
    show:
      !isCircular &&
      !OWN_GRID_TYPES.includes(input.type) &&
      (input.showGrid ?? true) &&
      style !== "none",
    borderColor: theme.border,
    strokeDashArray: GRID_DASH_LENGTHS[style],
    padding: GRID_PADDING,
    xaxis: { lines: { show: false } },
    yaxis: { lines: { show: true } },
  };
}

/**
 * The y text of a tooltip shared by every series. Apex leaves out of it the
 * series whose text is `null`, so a series with a gap there is not listed.
 */
export function sharedTooltipText(input: UseApexChartInput) {
  const write = input.yAxisFormatter ?? formatPlainAxisValue;
  return (value: number | null | undefined) =>
    isNumber(value) ? write(value) : null;
}

/** Tooltip behaviour; ApexChartHost's stylesheet paints it as a v2 menu. */
export function buildTooltip(
  input: UseApexChartInput,
  config: ApexTypeConfig,
): NonNullable<ApexOptions["tooltip"]> {
  const tooltip: NonNullable<ApexOptions["tooltip"]> = {
    enabled: input.showTooltip ?? true,
    shared: config.sharedTooltip,
    intersect: !config.sharedTooltip,
    marker: { show: true },
  };
  const categoryTitle = (value: string | number): string => {
    const categories = categoryLabelFormatter(input);
    return escapeChartText(
      categories ? categories(value) : String(value ?? ""),
    );
  };
  if (isHorizontalBar(input)) {
    tooltip.x = { formatter: categoryTitle };
  } else if (input.xaxisType === "datetime") {
    tooltip.x = { format: TOOLTIP_DATETIME_FORMAT };
  } else {
    tooltip.x = { formatter: categoryTitle };
  }
  tooltip.y = {
    ...(input.yAxisFormatter && { formatter: input.yAxisFormatter }),
    title: {
      formatter: (seriesName: string) =>
        seriesName ? `${escapeChartText(seriesName)}: ` : "",
    },
  };
  return tooltip;
}

function headMarker(
  series: ChartSeries[],
  color: string | undefined,
  theme: ApexThemeColors,
) {
  const lastIndex = (series[0]?.data.length ?? 0) - 1;
  if (lastIndex < 0 || !color) return [];
  return [
    {
      seriesIndex: 0,
      dataPointIndex: lastIndex,
      fillColor: color,
      strokeColor: theme.surface,
      size: HEAD_MARKER_SIZE,
    },
  ];
}

/**
 * Markers stay hidden except the head of the main line, so the latest value
 * reads at a glance.
 */
export function buildMarkers(
  input: UseApexChartInput,
  series: ChartSeries[],
  colors: string[],
  theme: ApexThemeColors,
): NonNullable<ApexOptions["markers"]> {
  if (POINT_MARKER_TYPES.includes(input.type)) {
    return {
      size: pointSize(input),
      strokeWidth: 0,
      hover: { sizeOffset: HOVER_POINT_SIZE_OFFSET },
    };
  }
  const showsHead = HEAD_MARKER_TYPES.includes(input.type) && !input.stacked;
  return {
    size: 0,

    strokeWidth: 0,
    hover: { size: HOVER_MARKER_SIZE },
    discrete: showsHead ? headMarker(series, colors[0], theme) : [],
  };
}

function pointSize(input: UseApexChartInput): number {
  return input.pointSize ?? DEFAULT_POINT_SIZE;
}

/**
 * How far a data label moves up: Apex centres it on its point, which hides a
 * scatter's point under its own label.
 */
export function dataLabelOffset(input: UseApexChartInput): number {
  if (!POINT_MARKER_TYPES.includes(input.type)) return 0;
  return -(pointSize(input) / HALF + POINT_LABEL_CLEARANCE);
}

/** Where Apex is drawing a data label. */
interface DataLabelContext {
  seriesIndex: number;
  dataPointIndex: number;
  w: { config: { series: ChartSeries[] } };
}

/** A point's own `label` when it has one, else the value Apex would print. */
function pointLabel(
  value: Parameters<
    NonNullable<NonNullable<ApexOptions["dataLabels"]>["formatter"]>
  >[0],
  context: DataLabelContext,
) {
  const point =
    context.w.config.series[context.seriesIndex]?.data[context.dataPointIndex];
  if (
    point === undefined ||
    point === null ||
    isNumber(point) ||
    !("label" in point)
  ) {
    return value;
  }
  return point.label || value;
}

/**
 * Value labels in mono, without Apex's default drop shadow. A circular chart
 * keeps Apex's own percent formatter: its series hold bare numbers.
 */
export function buildDataLabels(
  enabled: boolean,
  theme: ApexThemeColors,
  isCircular = false,
  offsetY = 0,
): NonNullable<ApexOptions["dataLabels"]> {
  const labels: NonNullable<ApexOptions["dataLabels"]> = {
    enabled,
    offsetY,
    dropShadow: { enabled: false },
    style: {
      fontSize: DATA_LABEL_FONT_SIZE,
      fontFamily: theme.atom.font,
      fontWeight: DATA_LABEL_FONT_WEIGHT,
    },
  };
  if (!isCircular) labels.formatter = pointLabel;
  return labels;
}
