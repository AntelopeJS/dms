// @vitest-environment jsdom
/**
 * Apex does not clamp a bar's corner radius to the bar. The host cuts it to
 * half the bar once Apex has laid the bars out, redraws only when that moves
 * the radius by more than half a pixel, and so converges.
 *
 * @packageDocumentation
 */
import { createApp, h, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ApexChartHost from "../layers/dms-ui/app/components/chart/ApexChartHost.vue";
import {
  barRadiusToRedraw,
  bearableBarRadius,
  requestedBarRadius,
  withBearableBarRadius,
} from "../layers/dms-ui/app/composables/chart/apexBarRadius";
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

  it("redraws only past half a pixel (fails when every layout redraws, which never converges)", () => {
    expect(barRadiusToRedraw(4, 4, 40)).toBeUndefined();
    expect(barRadiusToRedraw(4, 3.6, 40)).toBeUndefined();
    expect(barRadiusToRedraw(4, 3.4, 40)).toBe(4);
    expect(barRadiusToRedraw(1000, 1000, 40)).toBe(20);
    expect(barRadiusToRedraw(1000, 20, 40)).toBeUndefined();
  });

  it("reads the radius an options tree asks for, if any", () => {
    expect(
      requestedBarRadius({ plotOptions: { bar: { borderRadius: 7 } } }),
    ).toBe(7);
    expect(requestedBarRadius({ plotOptions: { bar: {} } })).toBeUndefined();
    expect(requestedBarRadius({ plotOptions: null })).toBeUndefined();
    expect(requestedBarRadius({})).toBeUndefined();
  });

  it("cuts the options' radius to the last bar size, and leaves them without one", () => {
    const options = {
      plotOptions: { bar: { borderRadius: 1000, columnWidth: "60%" } },
    };
    expect(withBearableBarRadius(options, 40)).toEqual({
      plotOptions: { bar: { borderRadius: 20, columnWidth: "60%" } },
    });
    expect(withBearableBarRadius(options, undefined)).toBe(options);
    const heatmap = { plotOptions: { heatmap: { radius: 1000 } } };
    expect(withBearableBarRadius(heatmap, 40)).toBe(heatmap);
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
    globals: { barWidth: number; animationEnded: boolean };
    config: { plotOptions: { bar: { borderRadius: number } } };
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

/** Mount a column chart host and give back the chart Apex drew once it has settled. */
async function drawnColumns(
  radius: number,
  { animations = ANIMATIONS_OFF, responsive = [], redrawCeiling }: ColumnOptions = {},
): Promise<DrawnChart> {
  const root = document.createElement("div");
  document.body.append(root);
  const drawn: DrawnChart[] = [];
  app = createApp(() =>
    h(ApexChartHost, {
      apexType: "bar",
      height: 300,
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
        plotOptions: {
          bar: { horizontal: false, borderRadius: radius, columnWidth: "60%" },
        },
      },
      series: [{ name: "Billed", data: [3, 5, 4] }],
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
