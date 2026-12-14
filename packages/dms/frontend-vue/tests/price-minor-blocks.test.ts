/**
 * The amount blocks (KPI card, chart card and its charts, top list, key-value
 * list) read their amounts in minor units unless `unit` says `"major"`: a
 * card holding 123456 writes €1,234.56, in its headline, its comparison, its
 * axis, its tooltip and its list, and an item's own `unit` wins over its
 * list's.
 *
 * @packageDocumentation
 */
import { createSSRApp, defineComponent, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chartRuntime } from "./helpers/charts-runtime";
import ChartCard from "../layers/dms-ui/app/components/chart/ChartCard.vue";
import Chart from "../layers/dms-ui/app/components/chart/ChartBlock.vue";
import KeyValueListBlock from "../layers/dms-ui/app/components/blocks/KeyValueListBlock.vue";
import KpiCard from "../layers/dms-ui/app/components/kpi/KpiCard.vue";
import TopListCard from "../layers/dms-ui/app/components/top-list/TopListCard.vue";
import type { MoneyUnit } from "../layers/dms-core/app/utils/money";
import type { ValuePrecision } from "../layers/dms-ui/app/composables/chart/types";

const MINOR_AMOUNT = 123456;
const MAJOR_AMOUNT = 1234.56;

const amountSeen = { value: MINOR_AMOUNT };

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
          props.options.yaxis.labels.formatter(amountSeen.value),
        ),
        h(
          "span",
          { class: "tooltip" },
          props.options.tooltip.y.formatter(amountSeen.value),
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
const SLOT_COMPONENTS = [
  "DmsCardPanel",
  "DmsClientOnly",
  "UIcon",
  "USkeleton",
  "DmsTrendBadge",
  "DmsSparklineChart",
  "UBadge",
];

interface CardAmount {
  unit?: MoneyUnit;
  currencyCode?: string;
  valuePrecision?: ValuePrecision;
}

async function renderCards(
  amount: number,
  { unit, currencyCode = "EUR", valuePrecision }: CardAmount,
) {
  amountSeen.value = amount;
  const props = {
    title: "Spend",
    componentId: "card",
    pageId: "money",
    valueFormat: "currency",
    unit,
    currencyCode,
    valuePrecision,
    fetchUrl: "/spend",
  } as const;
  const app = createSSRApp({
    render: () =>
      h("main", [
        h(ChartCard, props, () =>
          h(Chart, { type: "line", componentId: "plot", pageId: "money" }),
        ),
        h(KpiCard, props),
        h(TopListCard, props),
      ]),
  });
  for (const name of SLOT_COMPONENTS) app.component(name, Slot);
  app.component("DmsApexChartHost", PlotProbe);
  app.component("DmsTopListRow", Row);
  await chartRuntime(app, {
    value: amount,
    previousValue: amount,
    series: [{ name: "Spend", data: [amount] }],
    items: [{ id: "spend", title: "Spend", value: amount }],
  });
  await renderToString(app);
  return renderToString(app);
}

async function renderKeyValueList(
  items: ReadonlyArray<{ value: number; unit?: MoneyUnit }>,
  listUnit?: MoneyUnit,
) {
  const app = createSSRApp({
    render: () =>
      h(KeyValueListBlock, {
        componentId: "list",
        pageId: "money",
        currency: "EUR",
        unit: listUnit,
        card: false,
        items: items.map((item, index) => ({
          label: `Row${index}`,
          type: "money" as const,
          ...item,
        })),
      }),
  });
  for (const name of SLOT_COMPONENTS) app.component(name, Slot);
  await chartRuntime(app, null);
  return (await renderToString(app))
    .replaceAll(/<!--.*?-->/gs, "")
    .replaceAll(/<[^>]+>/g, "");
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    locale: ref("en-US"),
    t: (key: string, params?: Record<string, string>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("a KPI card, a chart card and a top list holding an amount", () => {
  it("read minor units by default, in every place they write it", async () => {
    const html = await renderCards(MINOR_AMOUNT, {
      valuePrecision: "native",
    });
    expect(html.split("€1,234.56")).toHaveLength(7);
    expect(html).toContain('class="axis">€1,234.56');
    expect(html).toContain('class="tooltip">€1,234.56');
    expect(html).toContain("<span>1,234.56</span>");
  });

  it("read minor units when they say so, as by default", async () => {
    const html = await renderCards(MINOR_AMOUNT, {
      unit: "minor",
      valuePrecision: "native",
    });
    expect(html.split("€1,234.56")).toHaveLength(7);
  });

  it("read the main unit with unit: major, as before", async () => {
    const html = await renderCards(MAJOR_AMOUNT, {
      unit: "major",
      valuePrecision: "native",
    });
    expect(html.split("€1,234.56")).toHaveLength(7);
    expect(html).toContain('class="axis">€1,234.56');
    expect(html).toContain('class="tooltip">€1,234.56');
  });

  it("keep the precision of the format: whole euros by default", async () => {
    const html = await renderCards(MINOR_AMOUNT, {});
    expect(html).toContain('class="axis">€1,235');
    expect(html).not.toContain("€123,456");
  });

  it("follow the decimals of their currency", async () => {
    const yen = await renderCards(MINOR_AMOUNT, {
      currencyCode: "JPY",
      valuePrecision: "native",
    });
    expect(yen).toContain('class="axis">¥123,456');
    const dinars = await renderCards(MINOR_AMOUNT, {
      currencyCode: "KWD",
      valuePrecision: "native",
    });
    expect(dinars).toMatch(/class="axis">KWD.123\.456/);
  });
});

describe("a key-value list holding an amount", () => {
  it("reads minor units by default", async () => {
    expect(await renderKeyValueList([{ value: MINOR_AMOUNT }])).toContain(
      "€1,234.56",
    );
  });

  it("reads the main unit when the list says major", async () => {
    expect(
      await renderKeyValueList([{ value: MAJOR_AMOUNT }], "major"),
    ).toContain("€1,234.56");
  });

  it("lets an item's own unit win over the list's", async () => {
    const text = await renderKeyValueList(
      [
        { value: MAJOR_AMOUNT, unit: "major" },
        { value: MINOR_AMOUNT, unit: "minor" },
      ],
      "minor",
    );
    expect(text).toBe("Row0€1,234.56Row1€1,234.56");
    const inverted = await renderKeyValueList(
      [
        { value: MAJOR_AMOUNT, unit: "major" },
        { value: MINOR_AMOUNT, unit: "minor" },
      ],
      "major",
    );
    expect(inverted).toBe("Row0€1,234.56Row1€1,234.56");
  });
});
