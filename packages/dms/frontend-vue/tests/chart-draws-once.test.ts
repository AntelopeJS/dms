// @vitest-environment jsdom
/**
 * New data reaches Apex as one update: the options and the series of a chart
 * change together when its period does, and Apex draws the chart once for
 * them, whatever its type. The host says each time Apex has drawn.
 *
 * @packageDocumentation
 */
import { createApp, h, ref, shallowRef, type ShallowRef } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ApexChartHost from "../layers/dms-ui/app/components/chart/ApexChartHost.vue";
import { useApexChart } from "../layers/dms-ui/app/composables/chart/useApexChart";
import type { UseApexChartInput } from "../layers/dms-ui/app/composables/chart/useApexChart.types";
import { installApexDom } from "./helpers/chart-extra-runtime";

type ChartInput = Pick<
  UseApexChartInput,
  "type" | "series" | "donutData" | "xaxisType" | "height" | "rawOptions"
>;

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 9, 1);
const daily = (days: number, step: number) =>
  Array.from({ length: days }, (_, day) => ({
    x: START + day * DAY_MS,
    y: (day + 1) * step,
  }));
const named = (labels: string[], step: number) =>
  labels.map((x, index) => ({ x, y: (index + 1) * step }));

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ROUND_COLUMNS = [{ key: "plotOptions.bar.borderRadius", value: "1000" }];

/** A chart, its input for each of two periods, and what it shows for the second. */
const PERIODS: Array<[string, ChartInput, ChartInput, string[]]> = [
  [
    "an area chart",
    {
      type: "area",
      xaxisType: "datetime",
      series: [{ name: "Visits", data: daily(6, 10) }],
    },
    {
      type: "area",
      xaxisType: "datetime",
      series: [{ name: "Visits", data: daily(12, 7) }],
    },
    ["12 points"],
  ],
  [
    "a bar chart",
    {
      type: "bar",
      series: [{ name: "Orders", data: named(["Mon", "Tue"], 3) }],
    },
    {
      type: "bar",
      series: [{ name: "Orders", data: named(["Wed", "Thu"], 8) }],
    },
    ["8", "16"],
  ],
  [
    "a bar chart whose round columns get wider",
    {
      type: "bar",
      rawOptions: ROUND_COLUMNS,
      series: [{ name: "Orders", data: named(WEEK, 3) }],
    },
    {
      type: "bar",
      rawOptions: ROUND_COLUMNS,
      series: [{ name: "Orders", data: named(["Wed", "Thu"], 8) }],
    },
    ["8", "16"],
  ],
  [
    "a donut chart",
    {
      type: "donut",
      series: [],
      donutData: [
        { label: "Paid", value: 3 },
        { label: "Late", value: 1 },
      ],
    },
    {
      type: "donut",
      series: [],
      donutData: [
        { label: "Paid", value: 5 },
        { label: "Late", value: 5 },
      ],
    },
    ["5", "5"],
  ],
  [
    "a heatmap",
    {
      type: "heatmap",
      series: [{ name: "Mon", data: named(["8h", "9h"], 2) }],
    },
    {
      type: "heatmap",
      series: [{ name: "Mon", data: named(["8h", "9h"], 6) }],
    },
    ["6", "12"],
  ],
];

interface HostInput {
  apexType: string;
  height: string | number;
  options: ReturnType<typeof useApexChart>["options"]["value"];
  series: unknown;
}

let app: ReturnType<typeof createApp> | undefined;
const drawn = vi.fn();

const settled = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
const SETTLE_MS = 50;

/** Mounts a chart and gives back what it shows, once Apex has drawn it. */
async function mountHost(hostInput: () => HostInput) {
  const root = document.createElement("div");
  document.body.append(root);
  app = createApp(() => h(ApexChartHost, { ...hostInput(), onDrawn: drawn }));
  app.mount(root);
  await vi.waitFor(() => expect(drawn).toHaveBeenCalled());
  await settled();
  drawn.mockClear();
  return () => shownIn(root);
}

function mountChart(input: ShallowRef<ChartInput>) {
  const apex = useApexChart(() => input.value);
  return mountHost(() => ({
    apexType: apex.apexType.value,
    height: input.value.height ?? "300px",
    options: apex.options.value,
    series: apex.series.value,
  }));
}

/** The value of each bar, slice and cell, or the number of points of a line. */
function shownIn(root: HTMLElement): Array<string | null> {
  const outline = root
    .querySelector('path.apexcharts-area[fill="none"]')
    ?.getAttribute("pathTo");
  if (outline) return [`${outline.split("C").length} points`];
  const marks = root.querySelectorAll("[val], path.apexcharts-pie-area");
  return [...marks].map(
    (mark) => mark.getAttribute("val") ?? mark.getAttribute("data:value"),
  );
}

beforeEach(() => {
  installApexDom();
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  drawn.mockClear();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it.each(PERIODS)(
  "draws %s once when its period changes (fails when the options and the series are two updates, or when the columns are drawn again to cut their radius)",
  async (_name, first, second, expected) => {
    const input = shallowRef(first);
    const shown = await mountChart(input);
    input.value = second;
    await vi.waitFor(() => expect(shown()).toEqual(expected));
    await settled();

    expect(drawn).toHaveBeenCalledTimes(1);
  },
);

it("draws a chart of plain numbers and no axis once for new numbers (fails when Apex takes the update for the last one and skips it)", async () => {
  const series = shallowRef([3, 1]);
  const shown = await mountHost(() => ({
    apexType: "donut",
    height: 300,
    options: { labels: ["Paid", "Late"] },
    series: series.value,
  }));
  series.value = [5, 5];
  await vi.waitFor(() => expect(shown()).toEqual(["5", "5"]));
  await settled();

  expect(drawn).toHaveBeenCalledTimes(1);
});

/** How far from its centre the radar draws its furthest point, in pixels. */
function radarReach(root: ParentNode): number {
  const outlines = [...root.querySelectorAll("path.apexcharts-radar")];
  const numbers = outlines.flatMap(
    (path) => path.getAttribute("pathTo")?.match(/-?[\d.]+/g) ?? [],
  );
  return Math.max(0, ...numbers.map((value) => Math.abs(Number(value))));
}

it("draws the polygons of a radar whose series set their own stroke, on its first drawing and on an update (fails when Apex sizes the radar from the list of widths)", async () => {
  const widths = shallowRef(5);
  const input = () => ({
    type: "radar" as const,
    series: [
      { name: "Actual", data: [80, 40, 60], strokeWidth: widths.value },
      { name: "Plan", data: [50, 70, 30], strokeDashArray: 6 },
    ],
  });
  const apex = useApexChart(input);
  await mountHost(() => ({
    apexType: apex.apexType.value,
    height: 300,
    options: apex.options.value,
    series: apex.series.value,
  }));
  expect(radarReach(document.body)).toBeGreaterThan(0);

  widths.value = 3;
  await vi.waitFor(() => expect(drawn).toHaveBeenCalled());
  await settled();
  expect(radarReach(document.body)).toBeGreaterThan(0);
});
