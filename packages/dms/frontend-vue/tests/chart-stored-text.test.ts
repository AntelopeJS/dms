// @vitest-environment jsdom
/**
 * A chart's series names and circular labels are values a record holds. The
 * chart library draws some of them as SVG text (a heatmap's axis, a donut's
 * centre) and writes others into the page as HTML (the legend, the tooltip).
 * `useApexChart` leaves the stored value as it is where the library draws it
 * as text, and escapes it only at the library's HTML exits, so a name such
 * as `R&D` reads as `R&D` everywhere and markup in one builds no element.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import { useApexChart } from "../layers/dms-ui/app/composables/chart/useApexChart";
import type { UseApexChartInput } from "../layers/dms-ui/app/composables/chart/useApexChart.types";
import {
  isFunction,
  isObject,
  isString,
} from "../layers/dms-core/app/utils/type-check";
import { sectionIn } from "./fixtures/axisCallbacks";

const MARKUP = 'R&D <img src=x onerror="boom()">';
const ESCAPED = "R&amp;D &lt;img src=x onerror=&quot;boom()&quot;&gt;";

type Chart = ReturnType<typeof useApexChart>;

function chartOf(input: Partial<UseApexChartInput>): Chart {
  return useApexChart(() => ({ type: "bar", series: [], ...input }));
}

/** The `name` the library draws as SVG text (a heatmap axis), as handed over. */
function firstSeriesName(chart: Chart): string {
  const series = chart.series.value;
  if (!Array.isArray(series)) throw new Error("the chart drew no series");
  const first: unknown = series[0];
  if (!isObject(first)) throw new Error("the first series is not an object");
  if (!isString(first.name)) throw new Error("the first series has no name");
  return first.name;
}

/** The circular labels the library draws, one of them in the donut centre. */
function circularLabels(chart: Chart): unknown[] {
  const labels = chart.options.value.labels;
  if (!Array.isArray(labels)) throw new Error("the chart drew no labels");
  return labels;
}

/** A string callback found at `key` in a section the library writes as HTML. */
function formatterIn(section: ReturnType<typeof sectionIn>, key: string) {
  const fn = Object.hasOwn(section, key) ? section[key] : undefined;
  if (!isFunction(fn)) throw new Error(`no ${key} formatter`);
  return (value: string): string => {
    const result: unknown = fn.call(section, value, {});
    if (!isString(result)) throw new Error(`the ${key} formatter gave no text`);
    return result;
  };
}

function legendText(chart: Chart): (value: string) => string {
  return formatterIn(sectionIn(chart.options.value, "legend"), "formatter");
}

function tooltipTitle(chart: Chart): (value: string) => string {
  return formatterIn(
    sectionIn(sectionIn(chart.options.value, "tooltip"), "x"),
    "formatter",
  );
}

function tooltipSeriesName(chart: Chart): (value: string) => string {
  const title = sectionIn(sectionIn(chart.options.value, "tooltip"), "y");
  if (!isObject(title.title)) throw new Error("the tooltip names no series");
  return formatterIn(title.title, "formatter");
}

describe("stored text a chart draws", () => {
  it("leaves a series name as stored, for the library to draw it as SVG text (fails when the name is escaped before the heatmap axis)", () => {
    const chart = chartOf({
      type: "heatmap",
      series: [{ name: MARKUP, data: [{ x: "Q1", y: 1 }] }],
    });

    expect(firstSeriesName(chart)).toBe(MARKUP);
  });

  it("leaves a circular label as stored, for the donut centre (fails when the label is escaped before the SVG centre)", () => {
    const chart = chartOf({
      type: "donut",
      donutData: [{ label: MARKUP, value: 3 }],
    });

    expect(circularLabels(chart)).toEqual([MARKUP]);
  });

  it("escapes the name at the legend's HTML exit (fails when the raw name reaches the legend)", () => {
    const chart = chartOf({ type: "bar", series: [] });

    expect(legendText(chart)(MARKUP)).toBe(ESCAPED);
    expect(legendText(chart)("R&D")).toBe("R&amp;D");
  });

  it("escapes the series name at the tooltip's HTML exit (fails when the raw name reaches the tooltip)", () => {
    const chart = chartOf({ type: "bar", series: [] });

    expect(tooltipSeriesName(chart)(MARKUP)).toBe(`${ESCAPED}: `);
  });

  it("escapes the category at the tooltip title, for a vertical and a horizontal bar (fails when the raw category reaches the tooltip title)", () => {
    expect(tooltipTitle(chartOf({ type: "bar" }))(MARKUP)).toBe(ESCAPED);
    expect(
      tooltipTitle(chartOf({ type: "bar", orientation: "horizontal" }))(MARKUP),
    ).toBe(ESCAPED);
  });

  it("builds no element at any HTML exit: the escaped text holds no angle bracket", () => {
    const chart = chartOf({ type: "bar", series: [] });
    for (const text of [
      legendText(chart)(MARKUP),
      tooltipTitle(chart)(MARKUP),
      tooltipSeriesName(chart)(MARKUP),
    ]) {
      expect(text).not.toMatch(/[<>]/);
    }
  });

  it("leaves a plain name and category untouched at every exit", () => {
    const chart = chartOf({ type: "bar", series: [] });
    expect(legendText(chart)("Net revenue")).toBe("Net revenue");
    expect(tooltipTitle(chart)("Q1")).toBe("Q1");
    expect(tooltipSeriesName(chart)("Net revenue")).toBe("Net revenue: ");
  });
});
