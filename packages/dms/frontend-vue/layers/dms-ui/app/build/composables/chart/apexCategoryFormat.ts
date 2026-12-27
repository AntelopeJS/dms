import {
  isNumber,
  isString,
} from "../../../../../dms-core/app/utils/type-check";
import type { UseApexChartInput } from "../../../composables/chart/useApexChart.types";

/** A horizontal bar puts its categories on the vertical axis, which Apex labels through the y formatter. */
export function isHorizontalBar(input: UseApexChartInput): boolean {
  return input.type === "bar" && input.orientation !== "vertical";
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A date with no time (`2026-10-01`) as the reader's midnight of that day.
 * `Date` reads it as midnight UTC, the day before for a reader west of UTC.
 * Any other value is returned as it is.
 */
export function atLocalMidnight<Value>(value: Value) {
  return isString(value) && DATE_ONLY.test(value) ? `${value}T00:00:00` : value;
}

/**
 * Writes a category as text: through `xAxisFormatter`, else as a date when
 * the axis is datetime and the category is a timestamp or a date string.
 */
export function categoryLabelFormatter(
  input: UseApexChartInput,
): ((value: string | number) => string) | undefined {
  const { xAxisFormatter } = input;
  if (xAxisFormatter) {
    return (value) =>
      xAxisFormatter(String(value), isNumber(value) ? value : undefined);
  }
  if (input.xaxisType !== "datetime") return undefined;
  const format = new Intl.DateTimeFormat(input.locale, { dateStyle: "medium" });
  return (value) => {
    const date = new Date(
      isString(value) && /^-?\d+$/.test(value)
        ? Number(value)
        : atLocalMidnight(value),
    );
    return Number.isNaN(date.getTime()) ? String(value) : format.format(date);
  };
}
