// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  h,
  nextTick,
  ref,
  type App,
  type FunctionalComponent,
} from "vue";
import DesignAtomSample from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/DesignAtomSample";
import {
  REGISTRY_FAMILIES,
  type RegistryFamily,
  type RegistryVariant,
} from "../layers/dms-ui/app/entries/utils/designRegistry";
import { defined } from "./helpers/defined";

const family = (id: RegistryFamily["id"]): RegistryFamily =>
  defined(REGISTRY_FAMILIES.find((entry) => entry.id === id));

const sample = (atom: RegistryVariant["atom"], variant: string) =>
  h(DesignAtomSample, { sample: { atom, variant } });

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    te: () => true,
    locale: ref("en-GB"),
  }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.unstubAllGlobals();
});

describe("the chart card", () => {
  const DmsChartBlock: FunctionalComponent<{
    type?: string;
    staticDataset?: unknown[];
  }> = (props, { attrs }) =>
    h("div", {
      "data-chart": props.type,
      "data-series": props.staticDataset?.length,
      "data-extra-props": Object.keys(attrs).join(" "),
      "data-dms-chart-sample-part": attrs["data-dms-chart-sample-part"],
    });
  DmsChartBlock.props = ["type", "staticDataset"];
  const DmsSparklineChart: FunctionalComponent = () =>
    h("svg", { "data-sparkline": "" });
  const DmsMeterBar: FunctionalComponent<{ legend?: boolean }> = (
    props,
    { attrs },
  ) =>
    h("div", {
      "data-meter": props.legend ? "legend" : "",
      "data-dms-chart-sample-part": attrs["data-dms-chart-sample-part"],
    });
  DmsMeterBar.props = { legend: Boolean };

  async function mountChart(): Promise<void> {
    host = document.createElement("div");
    document.body.append(host);
    app = createApp({ render: () => sample("chart", "default") });
    app.component("DmsChartBlock", DmsChartBlock);
    app.component("DmsSparklineChart", DmsSparklineChart);
    app.component("DmsMeterBar", DmsMeterBar);
    app.mount(host);
    await nextTick();
  }

  const part = (name: string) =>
    defined(host.querySelector(`[data-dms-chart-sample-part="${name}"]`));

  it("is one card that spans every state column, tuned as a whole atom (fails when the chart card is split in variants a scope cannot reach)", () => {
    expect(family("charts").variants).toEqual([
      { atom: "chart", variant: "default" },
    ]);
    expect(family("charts").spanning).toEqual(["chart:default"]);
    expect(family("charts").states).toEqual(["rest"]);
  });

  it("draws what the choices style: a two-series column chart, a donut of three slices, a sparkline and a meter with its legend (fails when a part is missing, so a choice has nowhere to show)", async () => {
    await mountChart();

    expect(part("column").getAttribute("data-chart")).toBe("column");
    expect(part("column").getAttribute("data-series")).toBe("2");
    expect(part("donut").getAttribute("data-chart")).toBe("donut");
    expect(part("donut").getAttribute("data-series")).toBe("3");
    expect(part("sparkline").querySelector("[data-sparkline]")).not.toBeNull();
    expect(part("meter").getAttribute("data-meter")).toBe("legend");
  });

  it("styles the charts through the design system alone, with no prop that wins over it (fails when the sample pins a stroke width, a grid, rounded corners or an arc width)", async () => {
    await mountChart();

    const passed = [...host.querySelectorAll("[data-chart]")].flatMap((chart) =>
      (chart.getAttribute("data-extra-props") ?? "")
        .split(" ")
        .map((name) => name.replaceAll("-", "").toLowerCase()),
    );
    expect(passed).toEqual(expect.not.arrayContaining(["strokewidth"]));
    for (const name of ["showgrid", "roundedcorners", "arcwidth"])
      expect(passed).not.toContain(name);
  });
});
