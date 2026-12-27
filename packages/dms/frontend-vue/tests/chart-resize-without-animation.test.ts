// @vitest-environment jsdom
import { createApp, h, ref } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ApexChartHost from "../layers/dms-ui/app/components/chart/ApexChartHost.vue";
import { installApexDom } from "./helpers/chart-extra-runtime";

const HOST_WIDTH = 520;
const STALE_WIDTH = 536;
let drawnWidth = HOST_WIDTH;
let app: ReturnType<typeof createApp> | undefined;
const mounted = vi.fn();
const updated = vi.fn();
const observers: Array<{ deliver: () => void }> = [];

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

async function mountChart(
  apexType: string,
  series: number[] | { data: (number | null)[] }[],
  options = {},
) {
  const root = document.createElement("div");
  document.body.append(root);
  app = createApp(() =>
    h(ApexChartHost, { apexType, height: 280, options, series }),
  );
  app.mount(root);
  await vi.waitFor(() => expect(mounted).toHaveBeenCalled(), {
    timeout: 3000,
  });
}

function mountDonut(redrawOnWindowResize = true) {
  return mountChart("donut", [5, 3, 2], {
    chart: {
      animations: { enabled: false },
      redrawOnWindowResize,
      events: { mounted, updated },
    },
    labels: ["Panels", "Batteries", "Inverters"],
    legend: { position: "bottom" },
  });
}

function deliverResizes(count: number) {
  for (let delivery = 0; delivery < count; delivery++) {
    for (const observer of observers) observer.deliver();
  }
}

beforeEach(() => {
  installApexDom();
  vi.stubGlobal("ResizeObserver", ControlledResizeObserver);
  observers.length = 0;
  drawnWidth = HOST_WIDTH;
  mounted.mockClear();
  updated.mockClear();
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return new DOMRect(
        0,
        0,
        this.matches("svg.apexcharts-svg") ? drawnWidth : HOST_WIDTH,
        280,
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

it("redraws nothing when only the donut's host height changes", async () => {
  await mountDonut();
  deliverResizes(3);
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(updated).not.toHaveBeenCalled();
});

it("redraws an unanimated chart drawn at another width than its host", async () => {
  drawnWidth = STALE_WIDTH;
  await mountDonut();
  deliverResizes(1);
  await vi.waitFor(() => expect(updated).toHaveBeenCalled(), { timeout: 3000 });
});

it("redraws a chart that opts out of window resizes when its host's width changes", async () => {
  drawnWidth = STALE_WIDTH;
  await mountDonut(false);
  deliverResizes(1);
  await vi.waitFor(() => expect(updated).toHaveBeenCalled(), { timeout: 3000 });
});

it("redraws a line chart whose last series draws no line (fails when it waits for the end of an animation Apex never reports)", async () => {
  drawnWidth = STALE_WIDTH;
  await mountChart(
    "line",
    [{ data: [12, 20, 42] }, { data: [null, null, 8] }],
    { chart: { events: { mounted, updated } } },
  );
  deliverResizes(1);
  await vi.waitFor(() => expect(updated).toHaveBeenCalled(), { timeout: 3000 });
});
