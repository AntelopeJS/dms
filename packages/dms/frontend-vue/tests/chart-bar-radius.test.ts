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

const updated = vi.fn();
const mounted = vi.fn();
let app: ReturnType<typeof createApp> | undefined;

beforeEach(() => {
  installApexDom();
  updated.mockClear();
  mounted.mockClear();
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface DrawnChart {
  w: {
    globals: { barWidth: number };
    config: { plotOptions: { bar: { borderRadius: number } } };
  };
}

/** Mount a column chart host and give back the chart Apex drew once it has settled. */
async function drawnColumns(radius: number): Promise<DrawnChart> {
  const root = document.createElement("div");
  document.body.append(root);
  const drawn: DrawnChart[] = [];
  app = createApp(() =>
    h(ApexChartHost, {
      apexType: "bar",
      height: 300,
      options: {
        chart: {
          animations: { enabled: false },
          events: {
            mounted: (chart: DrawnChart) => {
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
