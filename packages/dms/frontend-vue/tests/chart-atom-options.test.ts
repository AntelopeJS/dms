// @vitest-environment jsdom
/**
 * The options a chart hands Apex follow the design system's chart atom, and a
 * per-chart prop keeps priority over it. Only the CSS boundary is stubbed:
 * the variables are real rules, read through the chart's own probe.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useApexChart } from "../layers/dms-ui/app/composables/chart/useApexChart";
import type { UseApexChartInput } from "../layers/dms-ui/app/composables/chart/useApexChart.types";
import type {
  ChartSeries,
  DonutRecord,
} from "../layers/dms-ui/app/composables/chart/types";
import {
  buildPlotOptions,
  ringFitsSliceLabels,
} from "../layers/dms-ui/app/composables/chart/apexPlotOptions";
import { clearChartColorCache } from "../layers/dms-ui/app/composables/chart/useChartTheme";
import { sectionIn } from "./fixtures/axisCallbacks";
import { chartVariables, stubChartCss } from "./helpers/chart-css";

type Options = ReturnType<typeof useApexChart>["options"]["value"];

const BILLED: ChartSeries = { name: "Billed", data: [3, 5, 4] };
const PAID: ChartSeries = { name: "Paid", data: [2, 4, 3] };
const LATE: ChartSeries = { name: "Late", data: [1, 1, 2] };
const SERIES: ChartSeries[] = [BILLED, PAID, LATE];
const SLICES: DonutRecord[] = [
  { label: "Paid", value: 6 },
  { label: "Due", value: 3 },
  { label: "Late", value: 1 },
];
const OUTLINE = "rgb(4,5,6)";

beforeEach(() => {
  stubChartCss();
  clearChartColorCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  clearChartColorCache();
});

/** The options of a chart under a design system that sets these variables. */
function optionsUnder(
  atom: Record<string, string>,
  input: Partial<UseApexChartInput> = {},
): Options {
  chartVariables({ "--ui-border": OUTLINE, ...atom });
  clearChartColorCache();
  return useApexChart(() => ({ type: "column", series: SERIES, ...input }))
    .options.value;
}

function at(options: Options, ...path: string[]): Options {
  return path.reduce(sectionIn, options);
}

describe("bar radius", () => {
  it.each(["column", "bar"] as const)(
    "draws a %s with the design system's radius (fails when it keeps a constant 4)",
    (type) => {
      const bar = at(
        optionsUnder({ "--dms-chart-bar-radius": "12px" }, { type }),
        "plotOptions",
        "bar",
      );
      expect(bar.borderRadius).toBe(12);
    },
  );

  it("draws no corner radius when `roundedCorners` is false (fails when the theme beats the prop)", () => {
    const bar = at(
      optionsUnder(
        { "--dms-chart-bar-radius": "12px" },
        { roundedCorners: false },
      ),
      "plotOptions",
      "bar",
    );
    expect(bar.borderRadius).toBe(0);
  });

  it("rounds a heatmap's cells with the design system's radius (fails when the cells keep their constant radius)", () => {
    const heatmap = at(
      optionsUnder(
        { "--dms-chart-bar-radius": "12px" },
        { type: "heatmap", series: SERIES },
      ),
      "plotOptions",
      "heatmap",
    );
    expect(heatmap.radius).toBe(12);
  });
});

describe("legend marker", () => {
  it.each(["square", "circle"] as const)(
    "draws the legend key of a column chart as a %s (fails when the key is square whatever the design system says, which only the CSS corner can round)",
    (form) => {
      const legend = at(
        optionsUnder({ "--dms-chart-marker-shape": form }),
        "legend",
        "markers",
      );
      expect(legend.shape).toBe(form);
    },
  );

  it("draws the legend key of a donut as a circle too", () => {
    const legend = at(
      optionsUnder(
        { "--dms-chart-marker-shape": "circle" },
        { type: "donut", donutData: SLICES },
      ),
      "legend",
      "markers",
    );
    expect(legend.shape).toBe("circle");
  });
});

describe("grid", () => {
  it.each([
    ["solid", true, 0],
    ["dashed", true, 4],
    ["none", false, 0],
  ] as const)("draws a %s grid", (style, show, dash) => {
    const grid = at(optionsUnder({ "--dms-chart-grid-style": style }), "grid");
    expect(grid).toMatchObject({ show, strokeDashArray: dash });
  });

  it("hides the grid for `showGrid: false` under any style (fails when the theme beats the prop)", () => {
    const grid = at(
      optionsUnder({ "--dms-chart-grid-style": "dashed" }, { showGrid: false }),
      "grid",
    );
    expect(grid.show).toBe(false);
  });

  it("takes the design system's `none` when `showGrid` is true (fails when the prop forces the grid on)", () => {
    const grid = at(
      optionsUnder({ "--dms-chart-grid-style": "none" }, { showGrid: true }),
      "grid",
    );
    expect(grid.show).toBe(false);
  });

  it.each(["donut", "radar"] as const)(
    "leaves the %s without a cartesian grid under a dashed style",
    (type) => {
      const grid = at(
        optionsUnder(
          { "--dms-chart-grid-style": "dashed" },
          { type, series: SERIES, donutData: SLICES },
        ),
        "grid",
      );
      expect(grid.show).toBe(false);
    },
  );
});

describe("radar grid", () => {
  it("draws the rings and spokes of a radar in the chart grid color (fails when Apex keeps its near-white default)", () => {
    const polygons = at(
      optionsUnder({ "--dms-chart-grid": OUTLINE }, { type: "radar" }),
      "plotOptions",
      "radar",
      "polygons",
    );
    expect(polygons).toMatchObject({
      strokeColors: OUTLINE,
      connectorColors: OUTLINE,
    });
  });
});

describe("donut thickness", () => {
  function donutUnder(
    thickness: string,
    input: Partial<UseApexChartInput> = {},
  ) {
    const options = optionsUnder(
      { "--dms-chart-donut-thickness": thickness },
      { type: "donut", donutData: SLICES, ...input },
    );
    return {
      size: at(options, "plotOptions", "pie", "donut").size,
      sliceLabels: at(options, "dataLabels").enabled,
    };
  }

  it.each([
    ["24", "76%", false],
    ["14", "86%", false],
    ["40", "60%", true],
  ])(
    "draws a ring of thickness %s as %s, slice labels %s",
    (thickness, size, sliceLabels) => {
      expect(donutUnder(thickness)).toEqual({ size, sliceLabels });
    },
  );

  it("lets `arcWidth` win over the design system's thickness (fails when the theme beats the prop)", () => {
    expect(donutUnder("14", { arcWidth: 45 })).toEqual({
      size: "55%",
      sliceLabels: true,
    });
    expect(donutUnder("40", { arcWidth: 10 })).toEqual({
      size: "90%",
      sliceLabels: false,
    });
  });
});

describe("line width", () => {
  const LINES = { type: "line" as const, series: [BILLED, PAID] };

  it("draws the main line and the comparison in the design system's two widths (fails when the comparison keeps its constant width or takes the main line's)", () => {
    const stroke = at(
      optionsUnder(
        {
          "--dms-chart-line-width": "1.5px",
          "--dms-chart-comparison-line-width": "1px",
        },
        { ...LINES, comparisonSeriesCount: 1 },
      ),
      "stroke",
    );
    expect(stroke.width).toEqual([1.5, 1]);
  });

  it.each(["line", "area", "mixed"] as const)(
    "draws a %s in the design system's line width",
    (type) => {
      const stroke = at(
        optionsUnder(
          { "--dms-chart-line-width": "3.5px" },
          { type, series: [BILLED] },
        ),
        "stroke",
      );
      expect(stroke.width).toBe(3.5);
    },
  );

  it("lets `strokeWidth` win over the design system (fails when the theme beats the prop)", () => {
    const stroke = at(
      optionsUnder(
        { "--dms-chart-line-width": "3.5px" },
        { ...LINES, strokeWidth: 8, comparisonSeriesCount: 1 },
      ),
      "stroke",
    );
    expect(stroke.width).toBe(8);
  });

  it("lets a series' own `strokeWidth` win over the design system (fails when the theme's width overwrites it)", () => {
    const stroke = at(
      optionsUnder(
        { "--dms-chart-line-width": "3.5px" },
        {
          type: "line",
          series: [{ ...BILLED, strokeWidth: 6 }, PAID],
        },
      ),
      "stroke",
    );
    expect(stroke.width).toEqual([6, 3.5]);
  });

  it.each([
    ["radar", 2],
    ["rangeArea", 1],
    ["candlestick", 1],
  ] as const)(
    "keeps the %s's own width (fails when every chart takes the line width)",
    (type, width) => {
      const stroke = at(
        optionsUnder(
          { "--dms-chart-line-width": "3.5px" },
          { type, series: [BILLED] },
        ),
        "stroke",
      );
      expect(stroke.width).toBe(width);
    },
  );
});

describe("font", () => {
  const FONT = "Inter,sans-serif";

  it("draws the axis labels, data labels and donut centre in the design system's chart font (fails when any of the three keeps the label font)", () => {
    const column = optionsUnder(
      { "--dms-chart-font": FONT },
      { showLabels: true },
    );
    expect(at(column, "xaxis", "labels", "style").fontFamily).toBe(FONT);
    expect(at(column, "yaxis", "labels", "style").fontFamily).toBe(FONT);
    expect(at(column, "dataLabels", "style").fontFamily).toBe(FONT);
    const donut = optionsUnder(
      { "--dms-chart-font": FONT },
      { type: "donut", donutData: SLICES, centralSubLabel: "Total" },
    );
    expect(
      at(donut, "plotOptions", "pie", "donut", "labels", "name").fontFamily,
    ).toBe(FONT);
  });

  it("keeps the label font until the design system names a chart font (fails when the labels fall to the data font or the mono stack)", () => {
    const options = optionsUnder({ "--font-label": "Mono,monospace" });
    expect(at(options, "xaxis", "labels", "style").fontFamily).toBe(
      "Mono,monospace",
    );
  });
});

describe("series fill", () => {
  it.each(["flat", "outlined"])(
    "leaves a %s column to Apex's own fill",
    (fill) => {
      expect(
        optionsUnder({ "--dms-chart-series-fill": fill }).fill,
      ).toBeUndefined();
    },
  );

  it("fades a column from its tip to its base (fails when the gradient runs the other way)", () => {
    const fill = optionsUnder({ "--dms-chart-series-fill": "gradient" }).fill;
    expect(fill).toMatchObject({
      type: "gradient",
      gradient: { type: "vertical", opacityFrom: 1, opacityTo: 0.6 },
    });
  });

  it("fades a horizontal bar from its left base to its right tip (fails when a horizontal bar takes the column's vertical gradient)", () => {
    const fill = optionsUnder(
      { "--dms-chart-series-fill": "gradient" },
      { type: "bar" },
    ).fill;
    expect(fill).toMatchObject({
      gradient: { type: "horizontal", opacityFrom: 0.6, opacityTo: 1 },
    });
  });

  it("hatches every series after the first and keeps the first solid (fails when the first series is hatched too, or none is)", () => {
    const fill = optionsUnder({ "--dms-chart-series-fill": "hatched" }).fill;
    expect(fill).toMatchObject({
      type: ["solid", "pattern", "pattern"],
      pattern: { style: "slantedLines", width: 6, height: 6, strokeWidth: 2 },
    });
  });

  it("hatches every slice of a donut after the first (fails when only the series of a cartesian chart are hatched)", () => {
    const fill = optionsUnder(
      { "--dms-chart-series-fill": "hatched" },
      { type: "donut", donutData: SLICES },
    ).fill;
    expect(fill).toMatchObject({ type: ["solid", "pattern", "pattern"] });
  });

  it("leaves an area's gradient and a line's fill alone (fails when the fill applies to every chart)", () => {
    const area = optionsUnder(
      { "--dms-chart-series-fill": "hatched" },
      { type: "area", series: [BILLED] },
    ).fill;
    expect(area).toMatchObject({
      type: "gradient",
      gradient: { opacityTo: 0 },
    });
    expect(
      optionsUnder(
        { "--dms-chart-series-fill": "hatched" },
        { type: "line", series: [BILLED] },
      ).fill,
    ).toBeUndefined();
  });
});

describe("series outline", () => {
  it("outlines bars in the border colour (fails when the outline is drawn in the card's colour, or not at all)", () => {
    const stroke = at(
      optionsUnder({
        "--dms-chart-series-fill": "outlined",
        "--dms-chart-outline-width": "1px",
      }),
      "stroke",
    );
    expect(stroke).toMatchObject({ width: 1, colors: [OUTLINE] });
  });

  it("outlines a donut's slices in place of the card-coloured gap (fails when the slices keep the card-coloured gap stroke)", () => {
    const stroke = at(
      optionsUnder(
        {
          "--dms-chart-series-fill": "outlined",
          "--dms-chart-outline-width": "1px",
        },
        { type: "donut", donutData: SLICES },
      ),
      "stroke",
    );
    expect(stroke).toMatchObject({ width: 1, colors: [OUTLINE] });
  });

  it("outlines stacked segments in place of the 1.5 px gap (fails when stacked bars keep their gap stroke)", () => {
    const stroke = at(
      optionsUnder(
        {
          "--dms-chart-series-fill": "outlined",
          "--dms-chart-outline-width": "1px",
        },
        { stacked: true },
      ),
      "stroke",
    );
    expect(stroke).toMatchObject({ width: 1, colors: [OUTLINE] });
  });

  it("lets `strokeWidth` win over the outline width (fails when the theme beats the prop)", () => {
    const stroke = at(
      optionsUnder(
        {
          "--dms-chart-series-fill": "outlined",
          "--dms-chart-outline-width": "1px",
        },
        { strokeWidth: 3 },
      ),
      "stroke",
    );
    expect(stroke.width).toBe(3);
  });

  it("outlines no line (fails when a line takes the outline's width and colour)", () => {
    const stroke = at(
      optionsUnder(
        {
          "--dms-chart-series-fill": "outlined",
          "--dms-chart-outline-width": "1px",
        },
        { type: "line", series: [BILLED] },
      ),
      "stroke",
    );
    expect(stroke).toMatchObject({ width: 2.5 });
    expect(stroke.colors).toBeUndefined();
  });
});

describe("dimmed comparison", () => {
  it("keeps a dimmed comparison dimmed under a hatched fill (fails when the hatched fill drops the comparison's opacities)", () => {
    const fill = optionsUnder(
      { "--dms-chart-series-fill": "hatched" },
      { comparisonSeriesCount: 1, comparisonStyle: "dimmed" },
    ).fill;
    expect(fill).toMatchObject({ opacity: [1, 1, 0.4] });
  });

  it("dims both ends of a gradient for a dimmed comparison (fails when only one end of the gradient is dimmed)", () => {
    const fill = optionsUnder(
      { "--dms-chart-series-fill": "gradient" },
      { comparisonSeriesCount: 1, comparisonStyle: "dimmed" },
    ).fill;
    const gradient = at({ fill }, "fill", "gradient");
    expect(gradient.opacityFrom).toEqual([1, 1, 0.4]);
    expect(gradient.opacityTo).toEqual([0.6, 0.6, 0.6 * 0.4]);
  });
});

describe("the plot builders a module imports", () => {
  it("read the chart atom from the page when their caller passes none (fails when the atom parameter is required, which breaks a caller that predates it)", () => {
    chartVariables({
      "--dms-chart-bar-radius": "12px",
      "--dms-chart-donut-thickness": "40",
    });
    clearChartColorCache();
    const column: UseApexChartInput = { type: "column", series: SERIES };
    const donut: UseApexChartInput = {
      type: "donut",
      series: SERIES,
      donutData: SLICES,
    };
    expect(at(buildPlotOptions(column), "bar").borderRadius).toBe(12);
    expect(ringFitsSliceLabels(donut)).toBe(true);
  });
});
