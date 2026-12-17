import type { ApexOptions } from "apexcharts";
import type { ChartType } from "../../../composables/chart/types";
import type { UseApexChartInput } from "../../../composables/chart/useApexChart.types";
import { isHorizontalBar } from "./apexCategoryFormat";
import type { ChartAtom, ChartSeriesFill } from "./chartAtom";

type ApexFill = NonNullable<ApexOptions["fill"]>;

/**
 * The charts the atom's series fill restyles. An area, radar or range band
 * keeps the fill that draws it.
 */
const SERIES_FILL_TYPES: readonly ChartType[] = [
  "bar",
  "column",
  "donut",
  "pie",
];
const CIRCULAR_FILL_TYPES: readonly ChartType[] = ["donut", "pie"];

/** The opacity a gradient fill keeps at its base; its value end is fully drawn. */
const GRADIENT_BASE_OPACITY = 0.6;
const GRADIENT_END_OPACITY = 1;
const GRADIENT_STOPS = [0, 100];
const HATCH = {
  style: "slantedLines",
  width: 6,
  height: 6,
  strokeWidth: 2,
} as const;

/** The series fill a chart draws: the atom's on the charts it restyles, else `flat`. */
export function seriesFillOf(
  input: UseApexChartInput,
  atom: ChartAtom,
): ChartSeriesFill {
  return SERIES_FILL_TYPES.includes(input.type) ? atom.seriesFill : "flat";
}

/** The gradient of a bar: strongest at its value end, fading toward its base. */
function gradientFill(input: UseApexChartInput): ApexFill {
  const horizontal = isHorizontalBar(input);
  return {
    type: "gradient",
    gradient: {
      shadeIntensity: 0,
      type: horizontal ? "horizontal" : "vertical",
      opacityFrom: horizontal ? GRADIENT_BASE_OPACITY : GRADIENT_END_OPACITY,
      opacityTo: horizontal ? GRADIENT_END_OPACITY : GRADIENT_BASE_OPACITY,
      stops: GRADIENT_STOPS,
    },
  };
}

/** Every series (slice) after the first is hatched; the first stays solid. */
function hatchedFill(count: number): ApexFill {
  return {
    type: Array.from({ length: count }, (_, index) =>
      index === 0 ? "solid" : "pattern",
    ),
    pattern: HATCH,
  };
}

/**
 * The fill the atom's series fill draws on a bar, column, donut or pie, or
 * null where it leaves Apex's own (`flat`, `outlined`, any other chart).
 * `count` is the number of series (slices on a donut or pie).
 */
export function buildSeriesFill(
  input: UseApexChartInput,
  atom: ChartAtom,
  count: number,
): ApexFill | null {
  switch (seriesFillOf(input, atom)) {
    case "gradient":
      return gradientFill(input);
    case "hatched":
      return hatchedFill(count);
    default:
      return null;
  }
}

/** The number of series a chart fills: the slices of a donut or pie. */
export function seriesCount(
  input: UseApexChartInput,
  drawnSeries: number,
): number {
  return CIRCULAR_FILL_TYPES.includes(input.type)
    ? (input.donutData?.length ?? 0)
    : drawnSeries;
}

type OpacityList = number | number[] | undefined;

function scaled(opacity: OpacityList, factors: number[]): number[] {
  return factors.map(
    (factor, index) =>
      factor *
      (Array.isArray(opacity) ? (opacity[index] ?? 1) : (opacity ?? 1)),
  );
}

/**
 * A fill with the comparison series dimmed. A gradient reads its own
 * opacities, so its two ends scale by each series' factor.
 */
export function dimFill(fill: ApexFill, opacities: number[]): ApexFill {
  const gradient = fill.gradient;
  if (fill.type !== "gradient" || !gradient) {
    return { ...fill, opacity: opacities };
  }
  return {
    ...fill,
    opacity: opacities,
    gradient: {
      ...gradient,
      opacityFrom: scaled(gradient.opacityFrom, opacities),
      opacityTo: scaled(gradient.opacityTo, opacities),
    },
  };
}
