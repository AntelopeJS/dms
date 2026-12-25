import type { ApexOptions } from "apexcharts";
import type { UseApexChartInput } from "./useApexChart.types";
import type { ChartType } from "./types";
import type { RawOptionSection } from "../../build/composables/chart/apexRawOptions";
import {
  readChartAtom,
  type ChartAtom,
} from "../../build/composables/chart/chartAtom";
import {
  readThemeBorder,
  readThemeDimmed,
  readThemeHighlighted,
  readThemeTrack,
} from "./useChartTheme";

const DEFAULT_BAR_WIDTH_PCT = "60%";
const HUNDRED_PERCENT = 100;
/**
 * The thinnest ring, in percent of the radius, a slice label ("33.0%") fits
 * in: on a thinner one its white text runs past the ring onto the card.
 */
const MIN_LABELLED_ARC_WIDTH = 35;
const DEFAULT_RADIAL_HOLE = "60%";
const CENTER_NAME_FONT_SIZE = "10.5px";
const CENTER_NAME_FONT_WEIGHT = 600;
const CENTER_VALUE_FONT_SIZE = "20px";
const CENTER_VALUE_FONT_WEIGHT = 650;
const HEATMAP_DEFAULT_INTENSITY = 0.6;

type PlotOptions = NonNullable<ApexOptions["plotOptions"]>;
type PlotBuilder = (props: UseApexChartInput, atom: ChartAtom) => PlotOptions;

function widthValue(
  width: number | undefined,
  fallback: string,
): string | number {
  return width === undefined ? fallback : width;
}

function buildBarPlotOptions(
  input: UseApexChartInput,
  atom: ChartAtom,
  isHorizontal: boolean,
  widthInput: number | undefined,
): PlotOptions {
  const widthKey = isHorizontal ? "barHeight" : "columnWidth";
  return {
    bar: {
      horizontal: isHorizontal,
      borderRadius: input.roundedCorners === false ? 0 : atom.barRadius,
      borderRadiusApplication: "end",
      borderRadiusWhenStacked: "last",
      [widthKey]: widthValue(widthInput, DEFAULT_BAR_WIDTH_PCT),
      distributed: input.distributed ?? false,
    },
  };
}

/** The ring's thickness in percent of the radius: `arcWidth` wins over the design system's. */
function ringThickness(input: UseApexChartInput, atom: ChartAtom): number {
  return input.arcWidth ?? atom.donutThickness;
}

function donutSizeFor(input: UseApexChartInput, atom: ChartAtom): string {
  return `${HUNDRED_PERCENT - ringThickness(input, atom)}%`;
}

/**
 * Whether a slice label fits inside the chart's ring; always true off donuts.
 * `atom` is the design system's chart atom, read from the page when not given.
 */
export function ringFitsSliceLabels(
  input: UseApexChartInput,
  atom: ChartAtom = readChartAtom(),
): boolean {
  if (input.type !== "donut") return true;
  return ringThickness(input, atom) >= MIN_LABELLED_ARC_WIDTH;
}

/** v2 donut centre: mono eyebrow over a 20px value. */
function centerLabelStyles(atom: ChartAtom) {
  return {
    name: {
      fontFamily: atom.font,
      fontSize: CENTER_NAME_FONT_SIZE,
      fontWeight: CENTER_NAME_FONT_WEIGHT,
      color: readThemeDimmed(),
    },
    value: {
      fontSize: CENTER_VALUE_FONT_SIZE,
      fontWeight: CENTER_VALUE_FONT_WEIGHT,
      color: readThemeHighlighted(),
    },
  };
}

function buildDonutPlot(
  props: UseApexChartInput,
  atom: ChartAtom,
): PlotOptions {
  const styles = centerLabelStyles(atom);
  return {
    pie: {
      donut: {
        size: donutSizeFor(props, atom),
        labels: {
          show: !!(props.centralLabel || props.centralSubLabel),
          name: { ...styles.name, show: !!props.centralSubLabel },
          value: { ...styles.value, show: !!props.centralLabel },

          total: {
            ...styles.name,
            show: true,
            label: props.centralSubLabel || props.title || "",
            formatter: () => props.centralLabel ?? "",
          },
        },
      },
    },
  };
}

/** The radar's rings and spokes, which Apex paints near white by itself. */
function buildRadarPlot(): PlotOptions {
  const color = readThemeBorder();
  return {
    radar: { polygons: { strokeColors: color, connectorColors: color } },
  };
}

function buildRadialBarPlot(props: UseApexChartInput): PlotOptions {
  return {
    radialBar: {
      hollow: { size: props.hollowSize || DEFAULT_RADIAL_HOLE },
      track: { background: readThemeTrack() },
      dataLabels: {
        total: {
          show: !!props.showTotal,
          label: props.title || "",
        },
      },
    },
  };
}

function buildHeatmapPlot(
  props: UseApexChartInput,
  atom: ChartAtom,
): PlotOptions {
  return {
    heatmap: {
      shadeIntensity: props.shadeIntensity ?? HEATMAP_DEFAULT_INTENSITY,
      radius: atom.barRadius,
      distributed: props.distributed ?? false,
    },
  };
}

const PLOT_BUILDERS: Partial<Record<ChartType, PlotBuilder>> = {
  bar: (props, atom) =>
    buildBarPlotOptions(
      props,
      atom,
      props.orientation !== "vertical",
      props.barWidth,
    ),
  column: (props, atom) =>
    buildBarPlotOptions(props, atom, false, props.columnWidth),
  donut: buildDonutPlot,
  radar: buildRadarPlot,
  radialBar: buildRadialBarPlot,
  heatmap: buildHeatmapPlot,
};

/**
 * The plot options of the chart's type. `atom` is the design system's chart
 * atom, read from the page when not given.
 */
export function buildPlotOptions(
  input: UseApexChartInput,
  atom: ChartAtom = readChartAtom(),
): RawOptionSection {
  return PLOT_BUILDERS[input.type]?.(input, atom) ?? {};
}
