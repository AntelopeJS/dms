import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import type { ChartColorValue } from "@antelopejs/interface-dms/base/chart";
import { useApexChart } from "../layers/dms-ui/app/composables/chart/useApexChart";
import type { UseApexChartInput } from "../layers/dms-ui/app/composables/chart/useApexChart.types";
import {
  clearChartColorCache,
  readThemeMuted,
  resolveChartColor,
  resolveChartColors,
} from "../layers/dms-ui/app/composables/chart/useChartTheme";

const FALLBACK = "var(--ui-primary)";
const LIGHT = "rgb(124, 58, 237)";
const DARK = "rgb(167, 139, 250)";
const TOKENS: ChartColorValue[] = [
  "primary-500",
  "accent-50",
  "neutral-950",
  "--usage",
  "var(--usage)",
];
let computedColor = LIGHT;
const probe = { style: { backgroundColor: "" }, remove: vi.fn() };
const canvasContext = {
  fillStyle: "",
  fillRect: vi.fn(),
  getImageData: () => ({ data: [92, 76, 200, 255] }),
};
const canvas = { getContext: () => canvasContext };
const appendChild = vi.fn();
const getComputedStyle = vi.fn(() => ({
  backgroundColor: computedColor,
  getPropertyValue: () => "",
  width: "",
}));
const createElement = vi.fn<(tag: string) => typeof probe | typeof canvas>(
  () => probe,
);

function mockBrowser() {
  vi.stubGlobal("document", {
    body: { appendChild },
    querySelector: () => null,
    createElement,
  });
  vi.stubGlobal("getComputedStyle", getComputedStyle);
}

beforeEach(() => {
  computedColor = LIGHT;
  clearChartColorCache();
  vi.clearAllMocks();
  canvasContext.fillStyle = "";
});
afterEach(() => vi.unstubAllGlobals());

describe("chart color tokens", () => {
  registerChartTokenTests();
  registerChartRenderingTests();
});

function registerChartTokenTests() {
  it("falls back without accessing the DOM during SSR", () => {
    expect(resolveChartColors(TOKENS)).toEqual(TOKENS.map(() => FALLBACK));
    expect(resolveChartColor(undefined)).toBe(FALLBACK);
  });

  it.each([
    ["primary", "--ui-primary"],
    ["neutral", "--ui-text-toned"],
    ["primary-500", "--ui-color-primary-500"],
    ["accent-50", "--ui-color-primary-50"],
    ["neutral-950", "--ui-color-neutral-950"],
    ["--usage", "--usage"],
    ["var(--usage)", "--usage"],
  ])("resolves %s via %s", async (input, variable) => {
    mockBrowser();
    expect(resolveChartColor(input)).toBe(LIGHT);
    expect(probe.style.backgroundColor).toBe(`var(${variable}, ${FALLBACK})`);
    await Promise.resolve();
    expect(probe.remove).toHaveBeenCalledTimes(1);
  });

  it.each([
    "#abcdef",
    "rgb(1, 2, 3)",
    "hsl(0, 50%, 50%)",
    "unknown",
    "primary-123",
  ])("preserves legacy passthrough %s", (color) => {
    expect(resolveChartColor(color)).toBe(color);
  });

  it.each([
    ["rgb(14 165 233)", "rgb(14, 165, 233)"],
    ["rgb(14 165 233 / 0.5)", "rgba(14, 165, 233, 0.5)"],
    ["rgba(14 165 233 / 40%)", "rgba(14, 165, 233, 0.4)"],
  ])(
    "rewrites space-separated %s in the comma form Apex reads",
    (color, expected) => {
      expect(resolveChartColor(color)).toBe(expected);
    },
  );

  it.each(["", "transparent", "rgba(0, 0, 0, 0)"])(
    "falls back for unusable computed color %s",
    (color) => {
      mockBrowser();
      computedColor = color;
      expect(resolveChartColor("--missing")).toBe(FALLBACK);
    },
  );

  it("shares cache entries across equivalent spellings", () => {
    mockBrowser();
    resolveChartColors([
      "primary-500",
      "--ui-color-primary-500",
      "var(--ui-color-primary-500)",
    ]);
    expect(getComputedStyle).toHaveBeenCalledTimes(1);
  });

  it("does not cache SSR fallback before hydration", () => {
    expect(resolveChartColor("primary-500")).toBe(FALLBACK);
    mockBrowser();
    expect(resolveChartColor("primary-500")).toBe(LIGHT);
  });

  it("keeps text and chart fallbacks independent for the same variable", () => {
    mockBrowser();
    computedColor = "transparent";
    expect(readThemeMuted()).toBe("var(--ui-text-muted)");
    expect(resolveChartColor("--ui-text-muted")).toBe(FALLBACK);
  });

  it("recomputes Apex colors after theme cache invalidation", () => {
    mockBrowser();
    const input = reactive<UseApexChartInput>({
      type: "line",
      series: [],
      colors: TOKENS,
    });
    const chart = useApexChart(() => input);
    expect(chart.options.value.colors).toEqual(TOKENS.map(() => LIGHT));
    computedColor = DARK;
    clearChartColorCache();
    expect(chart.options.value.colors).toEqual(TOKENS.map(() => DARK));
  });

  it("resolves series overrides and annotation colors", () => {
    mockBrowser();
    const chart = useApexChart(() => ({
      type: "line",
      series: [{ name: "usage", color: "primary-500", data: [] }],
      annotations: [{ y: 10, color: "var(--usage)" }],
    }));
    expect(chart.options.value.colors).toEqual([LIGHT]);
    expect(chart.series.value).toEqual([
      expect.objectContaining({ color: LIGHT }),
    ]);
    expect(chart.options.value.annotations).toMatchObject({
      yaxis: [expect.objectContaining({ borderColor: LIGHT })],
    });
  });
}

function registerChartRenderingTests() {
  it("refreshes mixed series colors without mutating the input", () => {
    mockBrowser();
    const input = reactive<UseApexChartInput>({
      type: "mixed",
      series: [{ name: "usage", data: [] }],
      seriesDefs: [{ name: "usage", type: "line", color: "primary-500" }],
    });
    const chart = useApexChart(() => input);
    expect(chart.series.value).toEqual([
      expect.objectContaining({ color: LIGHT }),
    ]);
    computedColor = DARK;
    clearChartColorCache();
    expect(chart.series.value).toEqual([
      expect.objectContaining({ color: DARK }),
    ]);
    expect(input.series[0]?.color).toBeUndefined();
    expect(input.seriesDefs?.[0]?.color).toBe("primary-500");
  });

  it("normalizes modern color spaces through an sRGB canvas", () => {
    mockBrowser();
    computedColor = "oklch(0.5 0.2 280)";
    createElement.mockReturnValueOnce(probe);
    createElement.mockReturnValueOnce(canvas);
    expect(resolveChartColor("primary-500")).toBe("rgb(92, 76, 200)");
    expect(canvasContext.fillStyle).toBe(computedColor);
  });
}

it("reads an empty colour list as no list, so a series without a colour keeps its own (fails when it is drawn in its neighbour's colour)", () => {
  const series: UseApexChartInput["series"] = [
    { name: "Plan", data: [1] },
    { name: "Actual", color: "primary", data: [2] },
  ];
  const colorsOf = (colors?: ChartColorValue[]) =>
    useApexChart(() => ({ type: "line", series, colors })).options.value.colors;
  expect(colorsOf([])).toHaveLength(2);
  expect(colorsOf([])).toEqual(colorsOf());
});
