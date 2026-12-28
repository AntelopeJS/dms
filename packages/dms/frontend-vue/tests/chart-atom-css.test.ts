// @vitest-environment jsdom
/**
 * The sparkline and the meter draw from the design system's chart atom
 * through CSS alone, so a design system restyles them without a script: the
 * sparkline's stroke width, the meter's series fill, its outline and the
 * legend swatch's rounding.
 *
 * @packageDocumentation
 */
import { createApp, h, ref, type VNode } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SparklineChart from "../layers/dms-ui/app/components/chart/internal/SparklineChart.vue";
import MeterBar from "../layers/dms-ui/app/components/meter/MeterBar.vue";

type MeterProps = InstanceType<typeof MeterBar>["$props"];
type SparklineProps = InstanceType<typeof SparklineChart>["$props"];

const FIRST_IMAGE = "bg-(image:--dms-chart-fill-image)";
const LATER_IMAGE = "bg-(image:--dms-chart-secondary-fill-image)";
const SEGMENTS: NonNullable<MeterProps["segments"]> = [
  { value: 40, tone: "primary", label: "Paid" },
  { value: 30, tone: "warning", label: "Due" },
  { value: 10, tone: "error", label: "Late" },
];

let app: ReturnType<typeof createApp> | undefined;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ locale: ref("en"), t: String }));
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function mount(render: () => VNode): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  app = createApp(render);
  app.mount(root);
  return root;
}

function mountMeter(props: MeterProps): HTMLElement {
  return mount(() => h(MeterBar, props));
}

function mountSparkline(props: SparklineProps): HTMLElement {
  return mount(() => h(SparklineChart, props));
}

function fills(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("span[style*='width']")];
}

describe("meter", () => {
  it("draws a single value over the first series image (fails when a lone value takes the later series' image)", () => {
    const [fill] = fills(mountMeter({ value: 40 }));
    expect(fill?.classList).toContain(FIRST_IMAGE);
    expect(fill?.classList).not.toContain(LATER_IMAGE);
  });

  it("draws the first segment over the first image and every later one over the second (fails when every segment takes the first)", () => {
    const drawn = fills(mountMeter({ segments: SEGMENTS }));
    expect(drawn.map((fill) => fill.classList.contains(FIRST_IMAGE))).toEqual([
      true,
      false,
      false,
    ]);
    expect(drawn.map((fill) => fill.classList.contains(LATER_IMAGE))).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("outlines every segment in the border colour at the outline width (fails when only the first segment, or none, is outlined)", () => {
    const drawn = fills(mountMeter({ segments: SEGMENTS }));
    for (const fill of drawn) {
      expect(fill.classList).toContain(
        "inset-ring-(length:--dms-chart-outline-width)",
      );
      expect(fill.classList).toContain("inset-ring-(--ui-border)");
    }
  });

  it("rounds the legend swatch with the marker radius and gives it no fill image (fails when the swatch keeps its fixed corner or takes a series image)", () => {
    const root = mountMeter({ segments: SEGMENTS, legend: true });
    const swatches = [...root.querySelectorAll("i")];
    expect(swatches).toHaveLength(SEGMENTS.length);
    for (const swatch of swatches) {
      expect(swatch.classList).toContain("rounded-(--dms-chart-marker-radius)");
      expect(swatch.classList).not.toContain("rounded-xs");
      expect(swatch.classList).not.toContain(FIRST_IMAGE);
      expect(swatch.classList).not.toContain(LATER_IMAGE);
    }
  });
});

describe("sparkline", () => {
  it("strokes its line through the sparkline width variable and no constant (fails when the attribute stays)", () => {
    const root = mountSparkline({ values: [1, 3, 2, 4] });
    const line = root.querySelector("path[stroke-linecap]");
    expect(line?.getAttribute("stroke-width")).toBeNull();
    expect(line?.classList).toContain(
      "stroke-(length:--dms-chart-sparkline-width)",
    );
  });
});
