// @vitest-environment jsdom
import {
  createApp,
  defineComponent,
  h,
  ref,
  type App,
  type Component,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Chart from "../layers/dms-ui/app/components/chart/ChartBlock.vue";
import ChartCard from "../layers/dms-ui/app/components/chart/ChartCard.vue";
import EmptyState from "../layers/dms-ui/app/components/empty-state/EmptyState.vue";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";
import {
  extraRuntime,
  provideExtraRuntime,
  registerTextBoundaries,
} from "./helpers/chart-extra-runtime";
import { defined } from "./helpers/defined";

const ERROR_TITLE = "dms.blocks.load_error";
const NO_DATA = "dms.chart.no_data";
const PLOT = "plotted";

let fail = false;
let values = [3, 5];
let app: App | undefined;
const fetch = vi.fn(async () => {
  if (fail) throw new Error("500");
  return { series: values.length ? [{ name: "Spend", data: values }] : [] };
});

const Slot = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

const chartProps = {
  type: "line",
  componentId: "plot",
  pageId: "page",
} as const;

const Card = defineComponent({
  setup: () => () =>
    h(
      ChartCard,
      {
        title: "Spend",
        componentId: "card",
        pageId: "page",
        fetchUrl: "/spend",
      },
      () => h(Chart, chartProps),
    ),
});

const BLOCKS: Array<[string, Component, Record<string, string>]> = [
  ["Chart", Chart, { ...chartProps, fetchUrl: "/spend" }],
  ["ChartCard", Card, {}],
];

beforeEach(async () => {
  fail = false;
  values = [3, 5];
  fetch.mockClear();
  await extraRuntime(fetch);
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-US"), t: String }));
});

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

describe.each(BLOCKS)("%s whose route fails", (_, component, props) => {
  function mountBlock() {
    const root = document.createElement("div");
    app = createApp(component, props);
    provideExtraRuntime(app);
    registerTextBoundaries(app);
    app.config.globalProperties.$t = String;
    app.component("DmsEmptyState", EmptyState);
    app.component("DmsClientOnly", Slot);
    app.component(
      "DmsApexChartHost",
      defineComponent({ setup: () => () => h("output", PLOT) }),
    );
    app.mount(root);
    return root;
  }

  it("shows an error with a retry that draws the chart, not No data", async () => {
    fail = true;
    const root = mountBlock();
    await vi.waitFor(() => expect(root.textContent).toContain(ERROR_TITLE));
    expect(root.textContent).not.toContain(NO_DATA);
    expect(root.textContent).not.toContain(PLOT);
    fail = false;
    const retry = [...root.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("dms.blocks.retry"),
    );
    defined(retry).click();
    await vi.waitFor(() => expect(root.textContent).toContain(PLOT));
    expect(root.textContent).not.toContain(ERROR_TITLE);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps No data for an answer with nothing to draw", async () => {
    values = [];
    const root = mountBlock();
    await vi.waitFor(() => expect(root.textContent).toContain(NO_DATA));
    expect(root.textContent).not.toContain(ERROR_TITLE);
  });

  it("keeps the chart when only a refetch fails", async () => {
    const root = mountBlock();
    await vi.waitFor(() => expect(root.textContent).toContain(PLOT));
    fail = true;
    await refreshPageBlocks();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(root.textContent).toContain(PLOT);
    expect(root.textContent).not.toContain(ERROR_TITLE);
  });
});
