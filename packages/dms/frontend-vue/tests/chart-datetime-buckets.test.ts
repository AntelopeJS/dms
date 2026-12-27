import { createSSRApp, defineComponent, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Chart from "../layers/dms-ui/app/components/chart/ChartBlock.vue";
import type { ChartClickPayload } from "../layers/dms-ui/app/composables/chart/events";
import type { ChartSeries } from "../layers/dms-ui/app/composables/chart/types";
import { isNumber, isString } from "../layers/dms-core/app/utils/type-check";
import { chartRuntime } from "./helpers/charts-runtime";
import { defined } from "./helpers/defined";

type LabelFormatter = (
  value: string,
  timestamp?: number,
  opts?: { dateFormatter?: unknown; w?: unknown },
) => string;

interface ProbedOptions {
  chart: {
    events?: {
      dataPointSelection?: (
        event: null,
        context: null,
        opts: { seriesIndex: number; dataPointIndex: number },
      ) => void;
    };
  };
  xaxis: { type: string; labels: { formatter?: LabelFormatter } };
  yaxis: { labels: { formatter?: LabelFormatter } };
  tooltip: { x?: { formatter?: (value: string) => string } };
}

interface Probed {
  options: ProbedOptions;
  series: ChartSeries[];
}

let probed: Probed | null = null;

const PlotProbe = defineComponent(
  (props: { options: ProbedOptions; series: ChartSeries[] }) => () => {
    probed = { options: props.options, series: props.series };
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

function stacked(dates: string[]): ChartSeries[] {
  return ["Plan A", "Plan B"].map((name, offset) => ({
    name,
    data: dates.map((x, index) => ({ x, y: 10 + index + offset })),
  }));
}

async function draw(
  dates: string[],
  props: Partial<InstanceType<typeof Chart>["$props"]> = {},
): Promise<Probed> {
  probed = null;
  const app = createSSRApp({
    render: () =>
      h(Chart, {
        type: "column",
        stacked: true,
        xaxisType: "datetime",
        componentId: "revenue",
        pageId: "p",
        staticDataset: stacked(dates),
        ...props,
      }),
  });
  for (const name of ["DmsClientOnly", "USkeleton"]) {
    app.component(name, Slot);
  }
  app.component("DmsApexChartHost", PlotProbe);
  await chartRuntime(app);
  await renderToString(app);
  return defined(probed);
}

function xCoordinate(point: ChartSeries["data"][number]): string {
  if (isNumber(point) || !isString(point.x)) {
    throw new Error("expected a point with a string x coordinate");
  }
  return point.x;
}

function axisLabels(chart: Probed): string[] {
  const format = defined(chart.options.xaxis.labels.formatter);
  return defined(chart.series[0]).data.map((point) =>
    format(xCoordinate(point)),
  );
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-US"), t: String }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a column chart of calendar buckets on a datetime axis", () => {
  it("draws one column and one label per month", async () => {
    const chart = await draw(["2026-08-01", "2026-09-01", "2026-10-01"]);
    expect(chart.options.xaxis.type).toBe("category");
    expect(axisLabels(chart)).toEqual(["Aug 26", "Sep 26", "Oct 26"]);
    expect(chart.options.tooltip.x?.formatter?.("2026-09-01")).toBe(
      "September 2026",
    );
  });

  it("reads UTC-midnight months the way a route sends them", async () => {
    const chart = await draw([
      "2026-08-01T00:00:00.000Z",
      "2026-09-01T00:00:00.000Z",
    ]);
    expect(chart.options.xaxis.type).toBe("category");
    expect(defined(chart.series[0]).data.map(xCoordinate)).toEqual([
      "2026-08-01",
      "2026-09-01",
    ]);
  });

  it("draws one column and one label per day", async () => {
    const chart = await draw(["2026-10-01", "2026-10-02", "2026-10-03"]);
    expect(axisLabels(chart)).toEqual(["Oct 01", "Oct 02", "Oct 03"]);
  });

  it("writes the labels in Apex's tokens when Apex lends its formatter", async () => {
    const chart = await draw(["2026-08-01", "2026-09-01"], {
      xAxis: { datetimeFormat: "MMM" },
    });
    const dateFormatter = vi.fn(function (
      this: { w: unknown },
      date: Date,
      format: string,
    ) {
      return `${format}:${date.getMonth() + 1}:${String(this.w)}`;
    });
    const label = defined(chart.options.xaxis.labels.formatter)(
      "2026-09-01",
      0,
      {
        dateFormatter,
        w: "apex",
      },
    );
    expect(label).toBe("MMM:9:apex");
  });

  it("keeps an empty month in its slot", async () => {
    const chart = await draw(["2026-06-01", "2026-07-01", "2026-09-01"]);
    expect(axisLabels(chart)).toEqual(["Jun 26", "Jul 26", "Aug 26", "Sep 26"]);
    expect(defined(chart.series[0]).data[2]).toEqual({
      x: "2026-08-01",
      y: null,
    });
  });

  it("names the route's point when a column after a gap is clicked", async () => {
    vi.stubGlobal("window", new EventTarget());
    const clicks: ChartClickPayload[] = [];
    const chart = await draw(["2026-06-01", "2026-07-01", "2026-09-01"], {
      onPointClick: (payload: ChartClickPayload) => clicks.push(payload),
    });
    defined(defined(chart.options.chart.events).dataPointSelection)(
      null,
      null,
      {
        seriesIndex: 0,
        dataPointIndex: 3,
      },
    );
    expect(clicks[0]).toMatchObject({ dataPointIndex: 2, value: 12 });
  });

  it.each([
    ["weekly points", ["2026-09-07", "2026-09-14", "2026-09-21"]],
    ["mid-month dates", ["2026-08-01", "2026-08-15", "2026-09-01"]],
    ["times of day", ["2026-10-01T09:00:00", "2026-10-01T10:00:00"]],
  ])("keeps the datetime axis for %s", async (_, dates) => {
    const chart = await draw(dates);
    expect(chart.options.xaxis.type).toBe("datetime");
    expect(chart.options.xaxis.labels.formatter).toBeUndefined();
  });
});

describe("a date with no time on a datetime chart, read west of UTC", () => {
  beforeEach(() => vi.stubEnv("TZ", "America/New_York"));

  const localDays = (chart: Probed) =>
    defined(chart.series[0]).data.map((point) =>
      new Date(xCoordinate(point)).toLocaleDateString("en-US"),
    );

  it.each(["line", "area", "column", "scatter"] as const)(
    "places each point of a %s chart on its own day",
    async (type) => {
      const chart = await draw(["2026-10-01", "2026-10-08"], { type });
      expect(chart.options.xaxis.type).toBe("datetime");
      expect(localDays(chart)).toEqual(["10/1/2026", "10/8/2026"]);
    },
  );

  it("keeps a date with a time at its instant", async () => {
    const dates = ["2026-10-01T00:00:00Z", "2026-10-08T00:00:00Z"];
    const chart = await draw(dates, { type: "line" });
    expect(defined(chart.series[0]).data.map(xCoordinate)).toEqual(dates);
  });

  it("names each bar of a horizontal bar chart by its own day", async () => {
    const chart = await draw(["2026-10-01"], { type: "bar" });
    const label = defined(chart.options.yaxis.labels.formatter);
    const [point] = defined(chart.series[0]).data;
    expect(label(xCoordinate(defined(point)))).toBe("Oct 1, 2026");
    expect(chart.options.tooltip.x?.formatter?.("2026-10-01")).toBe(
      "Oct 1, 2026",
    );
  });
});
