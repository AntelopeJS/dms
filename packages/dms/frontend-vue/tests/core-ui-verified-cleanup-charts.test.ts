// @vitest-environment jsdom
import {
  type App,
  type Component,
  type VNode,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChartBlock from "../layers/dms-ui/app/components/chart/ChartBlock.vue";
import ChartCard from "../layers/dms-ui/app/components/chart/ChartCard.vue";
import KpiCard from "../layers/dms-ui/app/components/kpi/KpiCard.vue";
import TopListCard from "../layers/dms-ui/app/components/top-list/TopListCard.vue";
import CodeBlock from "../layers/dms-ui/app/components/blocks/CodeBlock.vue";
import MeterBlock from "../layers/dms-ui/app/components/meter/MeterBlock.vue";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import { browserRuntime, type ApiAnswer } from "./helpers/api-data-runtime";
import { stubBlockRuntime } from "./helpers/block-runtime";
import { defined } from "./helpers/defined";

type ComponentProps = NonNullable<VNode["props"]>;

let app: App | undefined;
let runtime: ReturnType<typeof browserRuntime> | undefined;
let host: HTMLDivElement;

const authFetch = vi.fn<(...args: unknown[]) => Promise<ApiAnswer>>();

async function flush(): Promise<void> {
  for (let i = 0; i < 4; i++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

function hasPropsObject(
  value: Component,
): value is Component & { props: object } {
  return "props" in value && isObject(value.props) && value.props !== null;
}

function propNamesOf(component: Component): string[] {
  return hasPropsObject(component) ? Object.keys(component.props) : [];
}

function createNotFoundError() {
  return Object.assign(new Error("Not found"), {
    statusCode: 404,
    data: { emptyState: { title: "Missing item" } },
  });
}

function registerBasicStubs(target: App) {
  for (const name of ["UIcon", "USkeleton", "UBadge"]) {
    target.component(
      name,
      defineComponent({
        setup:
          (_, { attrs, slots }) =>
          () =>
            h("span", { ...attrs, "data-stub": name }, slots.default?.()),
      }),
    );
  }
  target.component(
    "UButton",
    defineComponent({
      props: { label: String },
      setup:
        (props, { attrs, slots }) =>
        () =>
          h(
            "button",
            { ...attrs, "data-stub": "UButton" },
            slots.default?.() ?? props.label,
          ),
    }),
  );
  target.component(
    "DmsClientOnly",
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          slots.default?.(),
    }),
  );
  target.component(
    "DmsCardPanel",
    defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () =>
          h("div", { ...attrs, "data-card-panel": "" }, slots.default?.()),
    }),
  );
  target.component(
    "DmsEyebrowLabel",
    defineComponent({
      props: { label: String },
      setup: (props) => () => h("span", props.label),
    }),
  );
  target.component(
    "DmsEmptyState",
    defineComponent({
      props: { title: String, variant: String },
      setup:
        (props, { slots }) =>
        () =>
          h("div", { "data-empty-variant": props.variant }, [
            h("span", props.title),
            slots.actions?.(),
          ]),
    }),
  );
  target.component(
    "DmsTrendBadge",
    defineComponent({ setup: () => () => h("span", { "data-trend": "" }) }),
  );
  target.component(
    "DmsSparklineChart",
    defineComponent({ setup: () => () => h("span", { "data-sparkline": "" }) }),
  );
  target.component(
    "DmsMeterBar",
    defineComponent({
      props: { value: Number, max: Number, label: String },
      setup: (props) => () =>
        h(
          "div",
          { "data-meter": "" },
          `${props.label ?? ""}:${props.value}/${props.max}`,
        ),
    }),
  );
  target.component(
    "DmsCodeSnippet",
    defineComponent({
      props: { code: String, language: String },
      setup: (props) => () =>
        h("pre", { "data-language": props.language }, props.code),
    }),
  );
}

async function mountComponent(
  component: Component,
  props: ComponentProps,
  extraSetup?: (target: App) => void,
) {
  app?.unmount();
  runtime?.scope.stop();
  app = createApp({ render: () => h(component, props) });
  app.config.globalProperties.$t = (key: string) => key;
  runtime = browserRuntime(app);
  registerBasicStubs(app);
  extraSetup?.(app);
  app.mount(host);
  await flush();
}

beforeEach(async () => {
  authFetch.mockReset().mockResolvedValue(null);
  await stubBlockRuntime(authFetch);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
  vi.stubGlobal("useApiErrorPresenter", () => ({
    resolveError: () => ({ message: "Not found", severity: "error" }),
  }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  runtime?.scope.stop();
  runtime = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

describe("ChartBlock props and useApexChart forwarding (S2-01, S2-02)", () => {
  it("declares the full chart prop contract and forwards props + overrides into DmsApexChartHost", async () => {
    const propNames = propNamesOf(ChartBlock);
    for (const key of [
      "type",
      "title",
      "description",
      "fetchUrl",
      "height",
      "showGrid",
      "showTooltip",
      "showLegend",
      "legendPosition",
      "smooth",
      "curve",
      "stacked",
      "annotations",
      "autoYRange",
      "syncGroup",
      "color",
      "comparisonStyle",
      "staticDataset",
      "rawOptions",
      "yRange",
      "strokeWidth",
      "fillOpacity",
      "barWidth",
      "columnWidth",
      "roundedCorners",
      "orientation",
      "centralLabel",
      "centralSubLabel",
      "arcWidth",
      "hollowSize",
      "showTotal",
      "shadeIntensity",
      "distributed",
      "seriesDefs",
      "pointSize",
      "showLabels",
      "xaxisType",
      "xAxis",
      "xAxisFormatter",
    ]) {
      expect(propNames).toContain(key);
    }

    let hostAttrs: ComponentProps = {};
    await mountComponent(
      ChartBlock,
      {
        componentId: "revenue-chart",
        pageId: "dash",
        type: "bar",
        title: "Revenue",
        height: "240px",
        stacked: true,
        showGrid: false,
        showLegend: false,
        color: "#2563eb",
        syncGroup: "sales",
        staticDataset: [
          {
            name: "2026",
            data: [
              { x: "Jan", y: 10 },
              { x: "Feb", y: 20 },
            ],
          },
        ],
      },
      (target) => {
        target.component(
          "DmsApexChartHost",
          defineComponent({
            inheritAttrs: false,
            setup(_, { attrs }) {
              hostAttrs = attrs;
              return () => h("div", { "data-apex": "" });
            },
          }),
        );
      },
    );

    expect(hostAttrs["apex-type"]).toBe("bar");
    expect(hostAttrs.height).toBe("240px");
    expect(hostAttrs.options).toMatchObject({
      chart: { id: "revenue-chart", stacked: true, group: "sales" },
      grid: { show: false },
      legend: { show: false },
    });
  });
});

describe("FigureCardProps shared across ChartCard, KpiCard, and TopListCard (R1-02, S6-05)", () => {
  it("keeps all 8 shared figure-card props on ChartCard, KpiCard, and TopListCard", () => {
    const shared = [
      "fetchUrl",
      "fetchUrlMethod",
      "periodScope",
      "realtimeTopic",
      "valueFormat",
      "currencyCode",
      "unit",
      "valuePrecision",
    ];
    for (const component of [ChartCard, KpiCard, TopListCard]) {
      const names = propNamesOf(component);
      for (const prop of shared) {
        expect(names).toContain(prop);
      }
    }
  });
});

describe("KpiCard, CodeBlock, and MeterBlock fetch status states (S6-04, S1-42, S6-13)", () => {
  it("shows loading, error, and 404 not-found states in KpiCard (S6-04)", async () => {
    let resolveFetch: ((value: ApiAnswer) => void) | undefined;
    authFetch.mockImplementationOnce(
      () => new Promise((resolve) => (resolveFetch = resolve)),
    );
    await mountComponent(KpiCard, {
      componentId: "kpi-1",
      pageId: "dash",
      title: "MRR",
      fetchUrl: "/api/kpi",
    });
    expect(host.querySelector("[aria-busy='true']")).not.toBeNull();
    resolveFetch?.({ value: 42 });
    await flush();
    expect(host.textContent).toContain("42");

    authFetch.mockRejectedValueOnce(new Error("boom"));
    await mountComponent(KpiCard, {
      componentId: "kpi-2",
      pageId: "dash",
      title: "MRR",
      fetchUrl: "/api/kpi-err",
    });
    expect(host.textContent).toContain("dms.table.load_error_title");

    authFetch.mockRejectedValueOnce(createNotFoundError());
    await mountComponent(KpiCard, {
      componentId: "kpi-3",
      pageId: "dash",
      title: "MRR",
      fetchUrl: "/api/kpi-404",
    });
    expect(host.textContent).toContain("Missing item");
  });

  it("renders not-found state instead of generic load error on 404 in CodeBlock (S1-42)", async () => {
    authFetch.mockRejectedValueOnce(createNotFoundError());
    await mountComponent(CodeBlock, {
      componentId: "code-404",
      pageId: "dash",
      fetchUrl: "/api/code-404",
    });
    expect(host.textContent).toContain("Missing item");
    expect(host.textContent).not.toContain("dms.blocks.load_error");
    expect(host.querySelector("[data-stub='UButton']")).toBeNull();

    authFetch.mockRejectedValueOnce(new Error("boom"));
    await mountComponent(CodeBlock, {
      componentId: "code-err",
      pageId: "dash",
      fetchUrl: "/api/code-err",
    });
    expect(host.textContent).toContain("dms.blocks.load_error");
    expect(host.querySelector("[data-stub='UButton']")).not.toBeNull();
  });

  it("shows loading, error, 404 not-found, and loaded meter bar in MeterBlock (S6-13)", async () => {
    let resolveFetch: ((value: ApiAnswer) => void) | undefined;
    authFetch.mockImplementationOnce(
      () => new Promise((resolve) => (resolveFetch = resolve)),
    );
    await mountComponent(MeterBlock, {
      componentId: "meter-1",
      pageId: "dash",
      label: "Storage",
      fetchUrl: "/api/meter",
    });
    expect(host.querySelector("[aria-busy='true']")).not.toBeNull();
    resolveFetch?.({ value: 75, max: 100 });
    await flush();
    expect(defined(host.querySelector("[data-meter]")).textContent).toBe(
      "Storage:75/100",
    );

    authFetch.mockRejectedValueOnce(new Error("boom"));
    await mountComponent(MeterBlock, {
      componentId: "meter-2",
      pageId: "dash",
      label: "Storage",
      fetchUrl: "/api/meter-err",
    });
    expect(host.textContent).toContain("dms.table.load_error_title");

    authFetch.mockRejectedValueOnce(createNotFoundError());
    await mountComponent(MeterBlock, {
      componentId: "meter-3",
      pageId: "dash",
      label: "Storage",
      fetchUrl: "/api/meter-404",
    });
    expect(host.textContent).toContain("Missing item");
  });
});
