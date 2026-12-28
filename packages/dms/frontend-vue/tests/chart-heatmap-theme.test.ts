// @vitest-environment jsdom
import { createSSRApp, defineComponent, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Chart from "../layers/dms-ui/app/components/chart/ChartBlock.vue";
import { chartRuntime } from "./helpers/charts-runtime";
import { clearChartColorCache } from "../layers/dms-ui/app/composables/chart/useChartTheme";
import { defined } from "./helpers/defined";

const LIGHT_SURFACE = "rgb(255, 255, 255)";
const DARK_SURFACE = "rgb(10, 10, 10)";
const surface = { value: LIGHT_SURFACE };

const ROWS = [
  {
    name: "Mon",
    data: [
      { x: "09:00", y: 0 },
      { x: "10:00", y: 50 },
    ],
  },
  {
    name: "Tue",
    data: [
      { x: "09:00", y: 100 },
      { x: "10:00", y: 25 },
    ],
  },
];

interface HeatmapOptions {
  theme?: { mode?: string };
  plotOptions: {
    heatmap: {
      enableShades?: boolean;
      colorScale?: {
        ranges: Array<{
          color: string;
          from: number;
          to: number;
          name: string;
        }>;
      };
    };
  };
}

let drawn: HeatmapOptions | undefined;

const PlotProbe = defineComponent(
  (props: { options: HeatmapOptions }) => () => {
    drawn = props.options;
    return h("output");
  },
  { props: { options: { type: Object, required: true } } },
);
const Slot = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

async function heatmapOptions(
  props: Partial<InstanceType<typeof Chart>["$props"]>,
): Promise<HeatmapOptions> {
  clearChartColorCache();
  const app = createSSRApp({
    render: () =>
      h(Chart, {
        type: "heatmap",
        componentId: "heat",
        pageId: "p",
        staticDataset: ROWS,
        ...props,
      }),
  });
  for (const name of ["DmsClientOnly", "USkeleton"]) {
    app.component(name, Slot);
  }
  app.component("DmsApexChartHost", PlotProbe);
  drawn = undefined;
  await chartRuntime(app);
  await renderToString(app);
  return defined(drawn);
}

function rangeColors(options: HeatmapOptions): string[] {
  return (options.plotOptions.heatmap.colorScale?.ranges ?? []).map(
    (range) => range.color,
  );
}

beforeEach(() => {
  surface.value = LIGHT_SURFACE;
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-US"), t: String }));
  vi.stubGlobal("getComputedStyle", (element: HTMLElement) => ({
    backgroundColor: element.style.backgroundColor.includes("--ui-bg")
      ? surface.value
      : "rgb(128, 128, 128)",
    getPropertyValue: () => "",
  }));
});

afterEach(() => vi.unstubAllGlobals());

describe("heatmap colours", () => {
  it("shades one colour towards the card of either theme", async () => {
    const light = await heatmapOptions({ color: "#ff0000" });
    surface.value = DARK_SURFACE;
    const dark = await heatmapOptions({ color: "#ff0000" });
    expect(light.theme?.mode).toBe("light");
    expect(dark.theme?.mode).toBe("dark");
  });

  it("shades a distributed heatmap per theme too", async () => {
    surface.value = DARK_SURFACE;
    const options = await heatmapOptions({
      color: ["#ff0000", "#0000ff"],
      distributed: true,
    });
    expect(options.theme?.mode).toBe("dark");
  });

  it("fades several colours from the card surface to full", async () => {
    const colors = ["#ff0000", "#00ff00", "#0000ff"];
    const light = await heatmapOptions({ color: colors, shadeIntensity: 0.6 });
    surface.value = DARK_SURFACE;
    const dark = await heatmapOptions({ color: colors, shadeIntensity: 0.6 });

    expect(rangeColors(light)[0]).toBe("rgb(255, 153, 153)");
    expect(rangeColors(dark)[0]).toBe("rgb(108, 6, 6)");

    expect(rangeColors(light).at(-1)).toBe("rgb(0, 0, 255)");
    expect(rangeColors(dark).at(-1)).toBe("rgb(0, 0, 255)");

    expect(dark.plotOptions.heatmap.enableShades).toBe(false);
  });

  it("gives rates between 0 and 1 a colour each (fails when the bounds are rounded to whole numbers)", async () => {
    const rates = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1];
    const options = await heatmapOptions({
      color: ["#110000", "#220000", "#330000", "#440000", "#550000"],
      staticDataset: [
        { name: "Mon", data: rates.map((y, x) => ({ x: `${x}:00`, y })) },
      ],
    });
    const ranges = options.plotOptions.heatmap.colorScale?.ranges ?? [];
    const drawnIn = (rate: number) =>
      ranges.findLast(({ from, to }) => rate >= from && rate <= to)?.name;
    expect(rates.map(drawnIn)).toEqual([
      "0 – 0.2",
      "0 – 0.2",
      "0.2 – 0.4",
      "0.4 – 0.6",
      "0.6 – 0.8",
      "0.8 – 1",
      "0.8 – 1",
    ]);
  });

  it.each([
    { values: [0, 1, 2, 3], names: ["0", "1", "2", "3"] },
    { values: [-1, 0, 1, 2, 3], names: ["-1", "0", "1", "2", "3"] },
  ])(
    "gives each of the whole numbers $values a colour of its own, the lowest and the highest at the ends of the scale (fails when two of them share a range)",
    async ({ values, names }) => {
      const options = await heatmapOptions({
        color: ["#110000", "#220000", "#330000", "#440000", "#550000"],
        staticDataset: [
          { name: "Mon", data: values.map((y, x) => ({ x: `${x}:00`, y })) },
        ],
      });
      const ranges = options.plotOptions.heatmap.colorScale?.ranges ?? [];
      const drawnIn = values.map((value) =>
        ranges.findLast(({ from, to }) => value >= from && value <= to),
      );
      expect(drawnIn.map((range) => range?.name)).toEqual(names);
      const colors = drawnIn.map((range) => range?.color);
      expect(new Set(colors).size).toBe(values.length);
      const full = rangeColors(
        await heatmapOptions({
          color: ["#110000", "#220000", "#330000", "#440000", "#550000"],
        }),
      );
      expect([colors[0], colors.at(-1)]).toEqual([full[0], full.at(-1)]);
    },
  );

  it("leaves the theme of every other chart to its options", async () => {
    surface.value = DARK_SURFACE;
    expect((await heatmapOptions({ type: "column" })).theme).toBeUndefined();
  });
});
