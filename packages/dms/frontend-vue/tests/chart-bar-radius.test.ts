// @vitest-environment jsdom
/**
 * Apex does not clamp a bar's corner radius to the bar. The host cuts it to
 * half the bar once Apex has laid the bars out, redraws whenever the radius
 * drawn is not that one, and cuts a layout's size once, and so converges.
 *
 * @packageDocumentation
 */
import { createApp, h, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ApexChartHost from "../layers/dms-ui/app/components/chart/ApexChartHost.vue";
import {
  barRadiusToRedraw,
  barSizeOf,
  bearableBarRadius,
  heatmapCellSize,
  liveCorner,
  requestedRadius,
  withBearableRadius,
} from "../layers/dms-ui/app/entries/composables/chart/apexBarRadius";
import { installApexDom } from "./helpers/chart-extra-runtime";

describe("the radius a bar can bear", () => {
  it.each([
    [4, 40, 4],
    [12, 19, 9.5],
    [33_554_428, 40, 20],
    [0, 40, 0],
  ])(
    "cuts a %s px radius on a %s px bar to %s (fails when the radius is left unclamped or the bar's full size is allowed)",
    (requested, barSize, expected) => {
      expect(bearableBarRadius(requested, barSize)).toBe(expected);
    },
  );

  it.each([0, -3, Number.NaN])(
    "keeps the radius while the bar's size is %s (not laid out yet)",
    (barSize) => {
      expect(bearableBarRadius(12, barSize)).toBe(12);
    },
  );

  it("redraws until the radius drawn is the one the bar bears, and then stops (fails when a radius cut for another bar size stays, or a fitted radius redraws again)", () => {
    expect(barRadiusToRedraw(4, 4, 40)).toBeUndefined();
    expect(barRadiusToRedraw(4, 3.9, 40)).toBe(4);
    expect(barRadiusToRedraw(1000, 1000, 40)).toBe(20);
    expect(barRadiusToRedraw(1000, 20, 40)).toBeUndefined();
    expect(barRadiusToRedraw(1000, 15.075, 29.95)).toBe(14.975);
  });

  it("reads the radius of its own kind, and none when the options ask for none (fails when a missing radius reads as 0, or one kind reads the other's)", () => {
    expect(
      requestedRadius({ plotOptions: { bar: { borderRadius: 7 } } }, "bar"),
    ).toBe(7);
    expect(
      requestedRadius({ plotOptions: { heatmap: { radius: 5 } } }, "heatmap"),
    ).toBe(5);
    expect(
      requestedRadius({ plotOptions: { bar: {} } }, "bar"),
    ).toBeUndefined();
    expect(requestedRadius({ plotOptions: null }, "bar")).toBeUndefined();
    expect(requestedRadius({}, "heatmap")).toBeUndefined();
    expect(
      requestedRadius({ plotOptions: { heatmap: { radius: 5 } } }, "bar"),
    ).toBeUndefined();
  });

  it("cuts the options' radius to the last size of its own kind, and leaves them without one (fails when the cut lands in the other kind's section, or options without a size are rewritten)", () => {
    const options = {
      plotOptions: { bar: { borderRadius: 1000, columnWidth: "60%" } },
    };
    expect(withBearableRadius(options, "bar", 40)).toEqual({
      plotOptions: { bar: { borderRadius: 20, columnWidth: "60%" } },
    });
    expect(withBearableRadius(options, "bar", undefined)).toBe(options);
    expect(withBearableRadius(options, undefined, 40)).toBe(options);
    const heatmap = { plotOptions: { heatmap: { radius: 1000 } } };
    expect(withBearableRadius(heatmap, "bar", 40)).toBe(heatmap);
    expect(withBearableRadius(heatmap, "heatmap", 18)).toEqual({
      plotOptions: { heatmap: { radius: 9 } },
    });
  });
});

describe("the size a corner radius is cut against", () => {
  it("reads a column's width and a horizontal bar's height (fails when the size is read from the other axis)", () => {
    expect(barSizeOf(false, 30, 12)).toBe(30);
    expect(barSizeOf(true, 30, 12)).toBe(12);
    expect(barSizeOf(undefined, 30, 12)).toBe(30);
    expect(barSizeOf(false, undefined, 12)).toBeUndefined();
    expect(barSizeOf(false, 0, 12)).toBeUndefined();
  });

  it.each([
    [600, 60, 5, 3, 20],
    [100, 300, 5, 3, 20],
    [60, 20, 1, 1, 20],
  ])(
    "is the shorter side of a cell in a %s by %s grid of %s points and %s series (fails when the cell's width alone, or its area, is read)",
    (gridWidth, gridHeight, dataPoints, seriesCount, expected) => {
      expect(
        heatmapCellSize(gridWidth, gridHeight, dataPoints, seriesCount),
      ).toBe(expected);
    },
  );

  it.each([
    [undefined, 60, 5, 3],
    [600, 60, 0, 3],
    [600, 60, 5, 0],
    [Number.NaN, 60, 5, 3],
  ])(
    "is unknown while the grid is not laid out (%s, %s, %s, %s)",
    (gridWidth, gridHeight, dataPoints, seriesCount) => {
      expect(
        heatmapCellSize(gridWidth, gridHeight, dataPoints, seriesCount),
      ).toBeUndefined();
    },
  );

  it("cuts a 60 by 20 cell's pill radius to 10, so the corners stay circles (fails when only the cell's width bounds it, which draws an ellipse)", () => {
    const state = {
      globals: {
        gridWidth: 300,
        gridHeight: 60,
        dataPoints: 5,
        series: [1, 2, 3],
      },
      config: { plotOptions: { bar: {}, heatmap: { radius: 33_554_428 } } },
    };
    const corner = liveCorner("heatmap", state);
    expect(corner?.size).toBe(20);
    expect(
      barRadiusToRedraw(33_554_428, corner?.drawn ?? 0, corner?.size ?? 0),
    ).toBe(10);
    corner?.set(10);
    expect(state.config.plotOptions.heatmap.radius).toBe(10);
  });
});

const HOST_WIDTH = 600;
const STALE_WIDTH = 520;
let drawnWidth = HOST_WIDTH;
const updated = vi.fn();
const mounted = vi.fn();
const observers: Array<{ deliver: () => void }> = [];
let app: ReturnType<typeof createApp> | undefined;

/**
 * A ResizeObserver whose deliveries the test triggers, as a browser makes one
 * each time the observed box changes size.
 */
class ControlledResizeObserver implements ResizeObserver {
  readonly #callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
    observers.push(this);
  }

  deliver() {
    this.#callback([], this);
  }

  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  installApexDom();
  vi.stubGlobal("ResizeObserver", ControlledResizeObserver);
  observers.length = 0;
  drawnWidth = HOST_WIDTH;
  updated.mockClear();
  mounted.mockClear();
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return new DOMRect(
        0,
        0,
        this.matches("svg.apexcharts-svg") ? drawnWidth : HOST_WIDTH,
        300,
      );
    },
  );
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  observers.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface DrawnChart {
  update: () => Promise<DrawnChart>;
  w: {
    globals: {
      barWidth: number;
      gridWidth: number;
      gridHeight: number;
      dataPoints: number;
      series: unknown[];
      animationEnded: boolean;
    };
    config: {
      plotOptions: {
        bar: { borderRadius: number };
        heatmap: { radius: number };
      };
    };
  };
}

/**
 * Refuse the redraws a chart asks for past `ceiling`. A redraw that starts the
 * next one runs on microtasks and starves the test's timers, so a chart that
 * never settles would hang the run instead of failing it.
 */
function refuseRedrawsPast(chart: DrawnChart, ceiling: number): void {
  const update = chart.update.bind(chart);
  let redraws = 0;
  chart.update = () => {
    redraws += 1;
    return redraws > ceiling
      ? Promise.reject(new Error("the chart redraws without end"))
      : update();
  };
}

interface Animations {
  enabled: boolean;
  speed?: number;
  animateGradually?: { enabled: boolean };
}

const ANIMATIONS_OFF: Animations = { enabled: false };
const ANIMATIONS_ON: Animations = {
  enabled: true,
  speed: 20,
  animateGradually: { enabled: false },
};

interface Breakpoint {
  breakpoint: number;
  options: Record<string, never>;
}

interface ColumnOptions {
  animations?: Animations;
  responsive?: Breakpoint[];
  /** Redraws the chart may ask for before the test refuses the next. */
  redrawCeiling?: number;
}

interface PlotOptions {
  bar?: { horizontal: boolean; borderRadius: number; columnWidth: string };
  heatmap?: { radius: number };
}

interface ChartInput {
  apexType: string;
  /** Tall enough that jsdom's stand-in text sizes leave Apex a grid. */
  height: number;
  plotOptions: PlotOptions;
  series: unknown[];
}

/** Mount a chart host and give back the chart Apex drew once it has settled. */
async function drawnChart(
  { apexType, height, plotOptions, series }: ChartInput,
  {
    animations = ANIMATIONS_OFF,
    responsive = [],
    redrawCeiling,
  }: ColumnOptions = {},
): Promise<DrawnChart> {
  const root = document.createElement("div");
  document.body.append(root);
  const drawn: DrawnChart[] = [];
  app = createApp(() =>
    h(ApexChartHost, {
      apexType,
      height,
      options: {
        responsive,
        chart: {
          animations,
          events: {
            mounted: (chart: DrawnChart) => {
              if (redrawCeiling !== undefined) {
                refuseRedrawsPast(chart, redrawCeiling);
              }
              drawn.push(chart);
              mounted();
            },
            updated,
          },
        },
        plotOptions,
      },
      series,
    }),
  );
  app.mount(root);
  await vi.waitFor(() => expect(mounted).toHaveBeenCalled(), {
    timeout: 3000,
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  const [chart] = drawn;
  if (!chart) throw new Error("Apex drew no chart");
  return chart;
}

function drawnColumns(
  radius: number,
  options: ColumnOptions = {},
): Promise<DrawnChart> {
  return drawnChart(
    {
      apexType: "bar",
      height: 300,
      plotOptions: {
        bar: { horizontal: false, borderRadius: radius, columnWidth: "60%" },
      },
      series: [{ name: "Billed", data: [3, 5, 4] }],
    },
    options,
  );
}

function drawnHeatmap(radius: number): Promise<DrawnChart> {
  return drawnChart({
    apexType: "heatmap",
    height: 600,
    plotOptions: { heatmap: { radius } },
    series: [
      { name: "Mon", data: [1, 2, 3, 4, 5] },
      { name: "Tue", data: [5, 4, 3, 2, 1] },
      { name: "Wed", data: [2, 3, 1, 5, 4] },
    ],
  });
}

describe("the host's bars", () => {
  it("leaves a radius the bars can bear without a redraw (fails when it redraws on every draw)", async () => {
    const chart = await drawnColumns(4);
    expect(chart.w.config.plotOptions.bar.borderRadius).toBe(4);
    expect(chart.w.globals.barWidth).toBeGreaterThan(8);
    expect(updated).not.toHaveBeenCalled();
  });

  it("cuts a pill radius to half the bar in one redraw (fails when Apex is left to draw it or the redraw loops)", async () => {
    const chart = await drawnColumns(33_554_428);
    expect(chart.w.config.plotOptions.bar.borderRadius).toBe(
      chart.w.globals.barWidth / 2,
    );
    expect(updated).toHaveBeenCalledTimes(1);
  });
});

describe("the host's resize redraw after the radius fit, animations on", () => {
  it("leaves Apex's animation finished after the fit (fails when the fit redraws with the animation flag off, which leaves animationEnded false and the host's resize redraw idle)", async () => {
    const chart = await drawnColumns(33_554_428, { animations: ANIMATIONS_ON });
    expect(updated).toHaveBeenCalledTimes(1);
    expect(chart.w.globals.animationEnded).toBe(true);
  });

  it("redraws a fitted chart when its host's width changes (fails when the chart stays at its old width after a sidebar collapses)", async () => {
    await drawnColumns(33_554_428, { animations: ANIMATIONS_ON });
    const redrawsBefore = updated.mock.calls.length;
    drawnWidth = STALE_WIDTH;
    for (const observer of observers) observer.deliver();
    await vi.waitFor(
      () => expect(updated.mock.calls.length).toBeGreaterThan(redrawsBefore),
      { timeout: 3000 },
    );
  });

  it("cuts the radius again when its host narrows the bars by less than a pixel (fails when the pill radius cut for the wider bars stays, which draws each top lopsided)", async () => {
    const chart = await drawnColumns(33_554_428, { animations: ANIMATIONS_ON });
    const wideRadius = chart.w.config.plotOptions.bar.borderRadius;
    const redrawsBefore = updated.mock.calls.length;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
      HOST_WIDTH - 2,
    );
    drawnWidth = STALE_WIDTH;
    for (const observer of observers) observer.deliver();
    await vi.waitFor(
      () => expect(updated.mock.calls.length).toBeGreaterThan(redrawsBefore),
      { timeout: 3000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    const narrowHalf = chart.w.globals.barWidth / 2;
    expect(wideRadius - narrowHalf).toBeGreaterThan(0);
    expect(wideRadius - narrowHalf).toBeLessThan(0.5);
    expect(chart.w.config.plotOptions.bar.borderRadius).toBe(narrowHalf);
  });
});

const REDRAW_CEILING = 5;

describe("the host's bars under raw responsive options", () => {
  it("fits the radius once and stops (fails when Apex's rebuild of its configuration from the unclamped initial one starts a fit on every redraw)", async () => {
    await drawnColumns(33_554_428, {
      responsive: [{ breakpoint: 480, options: {} }],
      redrawCeiling: REDRAW_CEILING,
    });
    expect(updated).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(updated).toHaveBeenCalledTimes(1);
  });
});

describe("the host's heatmap cells", () => {
  it("leaves a radius the cells can bear without a redraw (fails when it redraws on every draw)", async () => {
    const chart = await drawnHeatmap(4);
    expect(chart.w.config.plotOptions.heatmap.radius).toBe(4);
    expect(updated).not.toHaveBeenCalled();
  });

  it("cuts a pill radius to half the cell's shorter side in one redraw (fails when the radius is left to SVG, which draws the corners of a wide cell as ellipses)", async () => {
    const { globals, config } = (await drawnHeatmap(33_554_428)).w;
    const shorterSide = Math.min(
      globals.gridWidth / globals.dataPoints,
      globals.gridHeight / globals.series.length,
    );
    expect(globals.gridWidth / globals.dataPoints).toBeGreaterThan(shorterSide);
    expect(config.plotOptions.heatmap.radius).toBe(shorterSide / 2);
    expect(updated).toHaveBeenCalledTimes(1);
  });
});
