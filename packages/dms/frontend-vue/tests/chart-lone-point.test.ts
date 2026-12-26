// @vitest-environment jsdom
import { createApp, h, ref } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ApexChartHost from "../layers/dms-ui/app/components/chart/ApexChartHost.vue";
import { installApexDom } from "./helpers/chart-extra-runtime";
import { installComponentStyles } from "./helpers/component-styles";

const LINE = [12, 20, 42];
const LAST_POINT_ONLY = [null, null, 8];

let app: ReturnType<typeof createApp> | undefined;

async function drawnSeries(type: string, rows: (number | null)[][]) {
  const drawn = vi.fn();
  const root = document.createElement("div");
  document.body.append(root);
  app = createApp(() =>
    h(ApexChartHost, {
      apexType: type,
      height: 300,
      options: { chart: { animations: { enabled: false } } },
      series: rows.map((data, index) => ({ name: `Series ${index}`, data })),
      onDrawn: drawn,
    }),
  );
  app.mount(root);
  await vi.waitFor(() => expect(drawn).toHaveBeenCalled(), { timeout: 3000 });
  return [...root.querySelectorAll(".apexcharts-series")].map((series) => {
    const dots = series.querySelector(".apexcharts-series-markers-wrap");
    return {
      lines: series.querySelectorAll(":scope > path").length,
      dots: dots?.querySelectorAll(".apexcharts-marker").length,
      opacity: dots && getComputedStyle(dots).opacity,
    };
  });
}

beforeEach(() => {
  installApexDom();
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
  installComponentStyles(
    "layers/dms-ui/app/components/chart/ApexChartHost.vue",
  );
});

afterEach(() => {
  app?.unmount();
  document.head.replaceChildren();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(["line", "area"])(
  "shows the only point of a chart of type %s when it is the last one (fails when the dots wait for a line Apex never draws)",
  async (type) => {
    const [series] = await drawnSeries(type, [LAST_POINT_ONLY]);
    expect(series?.lines).toBe(0);
    expect(series?.dots).toBeGreaterThan(0);
    expect(series?.opacity).toBe("1");
  },
);

it("shows a later series' only point beside a series with a line (fails when any line in the chart keeps the dots hidden)", async () => {
  const [first, second] = await drawnSeries("line", [LINE, LAST_POINT_ONLY]);
  expect(first?.lines).toBe(1);
  expect(second?.lines).toBe(0);
  expect(second?.opacity).toBe("1");
});
