import {
  isNumber,
  isObject,
} from "../../../../../dms-core/app/utils/type-check";
import type { ApexOptions } from "apexcharts";
import type { ChartSeries, ChartType } from "../../../composables/chart/types";
import type { UseApexChartInput } from "../../../composables/chart/useApexChart.types";
import {
  heatmapRangeColors,
  isDarkSurface,
} from "../../../composables/chart/heatmapColors";
import { readThemeSurface } from "../../../composables/chart/useChartTheme";

const VALUE_SCALED_TYPES: ChartType[] = ["heatmap"];
const VALUE_SCALED_PLOT_KEY: Partial<Record<ChartType, "heatmap">> = {
  heatmap: "heatmap",
};

function extractNumericValues(series: ChartSeries[]): number[] {
  const values: number[] = [];
  for (const entry of series) {
    for (const point of entry.data) {
      if (isNumber(point)) {
        values.push(point);
        continue;
      }
      if (point && isObject(point) && "y" in point) {
        const y = point.y;
        if (isNumber(y)) values.push(y);
      }
    }
  }
  return values;
}

interface ColorScaleRange {
  from: number;
  to: number;
  name: string;
  color: string;
}

const MAX_BOUND_DIGITS = 20;
const BOUND_PRECISION = 12;

/** Writes a bound with the decimals that tell it from the one a step away. */
function formatRangeBound(value: number, step: number): string {
  const digits = Math.ceil(-Math.log10(step)) + 1;
  return String(
    Number(value.toFixed(Math.min(Math.max(digits, 0), MAX_BOUND_DIGITS))),
  );
}

/**
 * One range per whole number from `min` to `max`, their colours spread over
 * the palette: Apex draws a value two ranges share in the colour of the last.
 */
function wholeValueRanges(
  min: number,
  max: number,
  palette: string[],
): ColorScaleRange[] {
  const span = max - min;
  return palette.slice(0, span + 1).map((fallback, index) => ({
    from: min + index,
    to: min + index,
    name: String(min + index),
    color:
      palette[Math.round((index * (palette.length - 1)) / span)] ?? fallback,
  }));
}

function buildValueBasedRanges(
  values: number[],
  palette: string[],
): ColorScaleRange[] {
  const lastColor = palette.at(-1);
  if (values.length === 0 || lastColor === undefined) return [];
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const wholeSpan = Math.ceil(highest) - Math.floor(lowest);
  const isNarrow = wholeSpan < palette.length;
  const keepsFractions =
    isNarrow && values.some((value) => !Number.isInteger(value));
  const min = keepsFractions ? lowest : Math.floor(lowest);
  const max = keepsFractions ? highest : Math.ceil(highest);
  if (min === max) {
    return [
      {
        from: min,
        to: max,
        name: String(min),
        color: lastColor,
      },
    ];
  }
  if (isNarrow && !keepsFractions) return wholeValueRanges(min, max, palette);
  const step = (max - min) / palette.length;
  const boundAt = (index: number): number => {
    if (index === 0) return min;
    if (index === palette.length) return max;
    const bound = min + step * index;
    return keepsFractions
      ? Number(bound.toPrecision(BOUND_PRECISION))
      : Math.round(bound);
  };
  return palette.map((color, index) => {
    const from = boundAt(index);
    const to = boundAt(index + 1);
    return {
      from,
      to,
      name: `${formatRangeBound(from, step)} – ${formatRangeBound(to, step)}`,
      color,
    };
  });
}

/** Splits heatmap values into theme-relative ranges without Apex's white shading. */
export function applyValueBasedColorScale(
  plotOptions: NonNullable<ApexOptions["plotOptions"]>,
  input: UseApexChartInput,
  series: ChartSeries[],
  palette: string[],
): void {
  const subKey = VALUE_SCALED_PLOT_KEY[input.type];
  if (!subKey) return;
  if (input.distributed) return;
  if (palette.length < 2) return;
  const subOptions = plotOptions[subKey] ?? {};
  const colors = heatmapRangeColors(
    palette,
    readThemeSurface(),
    Number(subOptions.shadeIntensity ?? 1),
  );
  const ranges = buildValueBasedRanges(extractNumericValues(series), colors);
  if (ranges.length === 0) return;
  subOptions.colorScale = { ranges };
  subOptions.enableShades = false;
  plotOptions[subKey] = subOptions;
}

/** Sets only the mode Apex's native heatmap shading reads. */
export function applyHeatmapThemeMode(
  baseOptions: ApexOptions,
  input: UseApexChartInput,
): void {
  if (!VALUE_SCALED_TYPES.includes(input.type)) return;
  baseOptions.theme = {
    mode: isDarkSurface(readThemeSurface()) ? "dark" : "light",
  };
}
