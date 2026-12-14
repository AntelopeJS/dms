import { createSSRApp, defineComponent, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chartRuntime } from "./helpers/charts-runtime";
import ChartCard from "../layers/dms-ui/app/components/chart/ChartCard.vue";
import Chart from "../layers/dms-ui/app/components/chart/ChartBlock.vue";
import KpiCard from "../layers/dms-ui/app/components/kpi/KpiCard.vue";
import TopListCard from "../layers/dms-ui/app/components/top-list/TopListCard.vue";
import type { ValuePrecision } from "../layers/dms-ui/app/composables/chart/types";

const AMOUNT = 9.391;

const PlotProbe = defineComponent(
  (props: {
    options: {
      yaxis: { labels: { formatter: (value: number) => string } };
      tooltip: { y: { formatter: (value: number) => string } };
    };
  }) =>
    () =>
      h("output", [
        h(
          "span",
          { class: "axis" },
          props.options.yaxis.labels.formatter(AMOUNT),
        ),
        h(
          "span",
          { class: "tooltip" },
          props.options.tooltip.y.formatter(AMOUNT),
        ),
      ]),
  { props: { options: { type: Object, required: true } } },
);
const Slot = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});
const Row = defineComponent({
  props: { formattedValue: { type: null } },
  setup: (props) => () => h("span", props.formattedValue),
});

function stubNuxt(locale: string) {
  vi.stubGlobal("useI18n", () => ({
    locale: ref(locale),
    t: (key: string, params?: Record<string, string>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }));
}

const SLOT_COMPONENTS = [
  "DmsCardPanel",
  "DmsClientOnly",
  "UIcon",
  "USkeleton",
  "DmsTrendBadge",
  "DmsSparklineChart",
  "UBadge",
];

type CardProps = InstanceType<typeof ChartCard>["$props"];

async function renderCards(
  currencyCode: string,
  locale: string,
  valuePrecision?: ValuePrecision,
) {
  stubNuxt(locale);
  const props: CardProps = {
    title: "Spend",
    componentId: "card",
    pageId: "precision",
    valueFormat: "currency",
    unit: "major",
    currencyCode,
    valuePrecision,
    fetchUrl: "/spend",
  };
  const app = createSSRApp({
    render: () =>
      h("main", [
        h(ChartCard, props, () =>
          h(Chart, { type: "line", componentId: "plot", pageId: "precision" }),
        ),
        h(KpiCard, props),
        h(TopListCard, props),
      ]),
  });
  for (const name of SLOT_COMPONENTS) app.component(name, Slot);
  app.component("DmsApexChartHost", PlotProbe);
  app.component("DmsTopListRow", Row);
  await chartRuntime(app, {
    value: AMOUNT,
    previousValue: AMOUNT,
    series: [{ name: "Spend", data: [AMOUNT] }],
    items: [{ id: "spend", title: "Spend", value: AMOUNT }],
  });
  await renderToString(app);
  return renderToString(app);
}

afterEach(() => vi.unstubAllGlobals());

describe("card → nested chart → Apex format propagation", () => {
  it.each(["EUR", "JPY", "KWD"])(
    "propagates native %s formatting to headline, comparison, axis, tooltip and list",
    async (currency) => {
      const expected = new Intl.NumberFormat("fr-FR", {
        style: "currency",
        currency,
      }).format(AMOUNT);
      const html = await renderCards(currency, "fr-FR", "native");

      expect(html.split(expected)).toHaveLength(7);
      expect(html).toContain(`class="axis">${expected}`);
      expect(html).toContain(`class="tooltip">${expected}`);
      const numeric = new Intl.NumberFormat("fr-FR", {
        style: "currency",
        currency,
      })
        .formatToParts(AMOUNT)
        .filter((part) => part.type !== "currency")
        .map((part) => part.value)
        .join("")
        .trim();
      expect(html).toContain(`<span>${numeric}</span>`);
    },
  );

  it("preserves defaults and honours explicit zero and three digits", async () => {
    expect(await renderCards("EUR", "en-US")).toContain('class="axis">€9');
    expect(await renderCards("EUR", "en-US", 0)).toContain(
      'class="tooltip">€9',
    );
    expect(await renderCards("EUR", "en-US", 3)).toContain(
      'class="tooltip">€9.391',
    );
  });
});
