// @vitest-environment jsdom
/**
 * A bare chart reads its data source's `series` shape, which the block
 * registry declares as one point per group: what a route the Builder
 * generates answers.
 *
 * @packageDocumentation
 */
import { defineComponent, h, ref, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serverRender } from "./helpers/api-data-runtime";
import { stubBlockRuntime } from "./helpers/block-runtime";
import Chart from "../layers/dms-ui/app/components/chart/ChartBlock.vue";
import ChartCard from "../layers/dms-ui/app/components/chart/ChartCard.vue";
import type { ChartSeries } from "../layers/dms-ui/app/composables/chart/types";

const TITLE = "Invoices by month";

type ChartProps = InstanceType<typeof Chart>["$props"];

const authFetch = vi.fn();

let plotted: ChartSeries[] = [];

const PlotProbe = defineComponent(
  (props: { options: object; series: ChartSeries[] }) => () => {
    plotted = props.series;
    return h("output");
  },
  {
    props: {
      options: { type: Object, required: true },
      series: { type: Array, required: true },
    },
  },
);
const Slot = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

function registerUi(app: App): void {
  for (const name of ["DmsCardPanel", "DmsClientOnly", "UIcon", "USkeleton"])
    app.component(name, Slot);
  app.component("DmsApexChartHost", PlotProbe);
}

function cardPage(xaxisType?: ChartProps["xaxisType"]) {
  return defineComponent({
    setup: () => () =>
      h(
        ChartCard,
        {
          title: TITLE,
          fetchUrl: "/stats/invoices-by-month",
          componentId: "card",
          pageId: "stats",
        },
        () =>
          h(Chart, {
            type: "line",
            xaxisType,
            componentId: "plot",
            pageId: "stats",
          }),
      ),
  });
}

function chartPage(
  type: ChartProps["type"],
  xaxisType?: ChartProps["xaxisType"],
) {
  return defineComponent({
    setup: () => () =>
      h(Chart, {
        type,
        title: TITLE,
        xaxisType,
        fetchUrl: "/stats/invoices-by-month",
        componentId: "plot",
        pageId: "stats",
      }),
  });
}

async function plottedSeries(
  type: ChartProps["type"],
  xaxisType?: ChartProps["xaxisType"],
) {
  plotted = [];
  await serverRender(chartPage(type, xaxisType), registerUi);
  return plotted;
}

beforeEach(async () => {
  await stubBlockRuntime(authFetch);
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-US"), t: String }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("a bare chart fed one point per group", () => {
  beforeEach(() => {
    authFetch.mockResolvedValue({
      series: [
        { x: 202112, y: 7 },
        { x: 202201, y: 6 },
        { x: "France", y: null },
      ],
    });
  });

  it.each(["column", "bar", "line"] as const)(
    "draws the points as one series named after the %s chart, each group a category",
    async (type) => {
      expect(await plottedSeries(type)).toEqual([
        {
          name: TITLE,
          data: [
            { x: "202112", y: 7 },
            { x: "202201", y: 6 },
            { x: "France", y: null },
          ],
        },
      ]);
    },
  );

  it("keeps a numeric group numeric on a numeric axis", async () => {
    const [series] = await plottedSeries("line", "numeric");
    expect(series.data[0]).toEqual({ x: 202112, y: 7 });
  });

  it.each([undefined, "category", "numeric", "datetime"] as const)(
    "draws the same points inside a ChartCard on a %s axis",
    async (xaxisType) => {
      const bare = await plottedSeries("line", xaxisType);
      plotted = [];
      await serverRender(cardPage(xaxisType), registerUi);
      expect(plotted).toEqual(bare);
    },
  );
});
