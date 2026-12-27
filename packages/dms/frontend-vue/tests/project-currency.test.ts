/**
 * The DMS module config's `currency` is the currency every block writes an
 * amount in when it names none. A card that hard-codes euros ignores it, and
 * a card whose own `currencyCode` stops winning ignores the block's option.
 *
 * @packageDocumentation
 */
import { createSSRApp, defineComponent, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chartRuntime } from "./helpers/charts-runtime";
import { engine } from "./helpers/api-data-runtime";
import ChartCard from "../layers/dms-ui/app/components/chart/ChartCard.vue";
import KeyValueListBlock from "../layers/dms-ui/app/components/blocks/KeyValueListBlock.vue";
import KpiCard from "../layers/dms-ui/app/components/kpi/KpiCard.vue";
import TopListCard from "../layers/dms-ui/app/components/top-list/TopListCard.vue";
import { useDefaultCurrency } from "../layers/dms-core/app/composables/useDefaultCurrency";
import { useRegionalFormat } from "../layers/dms-core/app/composables/user/useRegionalFormat";
import { formatPrice } from "../layers/dms-core/app/utils/formatter";

const AMOUNT = 123400;
const LOCALE = "en-US";

function configureProject(currency: string | undefined) {
  engine.useDmsRuntimeConfig().public = {
    dms: { baseURL: "https://api.test", currency },
  };
}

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

/** The text a render shows: a KPI card writes the unit and the figure in two spans. */
function textOf(html: string): string {
  return html.replaceAll(/<!--.*?-->/gs, "").replaceAll(/<[^>]+>/g, "");
}

interface CardOptions {
  currencyCode?: string;
}

async function renderCard(
  card: typeof ChartCard | typeof KpiCard | typeof TopListCard,
  { currencyCode }: CardOptions,
) {
  vi.stubGlobal("useI18n", () => ({
    locale: ref(LOCALE),
    t: (key: string) => key,
  }));
  const app = createSSRApp({
    render: () =>
      h(card, {
        title: "Spend",
        componentId: "card",
        pageId: "currency",
        valueFormat: "currency",
        currencyCode,
        fetchUrl: "/spend",
      }),
  });
  for (const name of SLOT_COMPONENTS) app.component(name, Slot);
  app.component("DmsTopListRow", Row);
  await chartRuntime(app, {
    value: AMOUNT,
    items: [{ id: "spend", title: "Spend", value: AMOUNT }],
  });
  await renderToString(app);
  return textOf(await renderToString(app));
}

async function renderKeyValueList(currency: string | undefined) {
  vi.stubGlobal("useI18n", () => ({
    locale: ref(LOCALE),
    t: (key: string) => key,
  }));
  const app = createSSRApp({
    render: () =>
      h(KeyValueListBlock, {
        componentId: "list",
        pageId: "currency",
        currency,
        items: [{ label: "Total", value: AMOUNT, type: "money" }],
      }),
  });
  for (const name of SLOT_COMPONENTS) app.component(name, Slot);
  await chartRuntime(app, null);
  return textOf(await renderToString(app));
}

beforeEach(() => configureProject(undefined));
afterEach(() => {
  vi.unstubAllGlobals();
  configureProject(undefined);
});

describe("useDefaultCurrency", () => {
  it("reads the project's currency from the public runtime config", () => {
    configureProject("USD");
    expect(useDefaultCurrency()).toBe("USD");
  });

  it("keeps euros for a project that sets none", () => {
    expect(useDefaultCurrency()).toBe("EUR");
  });
});

describe.each([
  ["KpiCard", KpiCard],
  ["ChartCard", ChartCard],
  ["TopListCard", TopListCard],
])("a %s with no currencyCode", (_name, card) => {
  it("writes its amounts in the project's currency", async () => {
    configureProject("USD");
    const html = await renderCard(card, {});
    expect(html).toContain("$1,234");
    expect(html).not.toContain("€");
  });

  it("keeps euros when the project sets no currency", async () => {
    expect(await renderCard(card, {})).toContain("€1,234");
  });

  it("lets its own currencyCode win over the project's", async () => {
    configureProject("USD");
    const html = await renderCard(card, { currencyCode: "GBP" });
    expect(html).toContain("£1,234");
    expect(html).not.toContain("$");
  });

  it.each(["", "dollars"])(
    "takes the project's currency for the unusable currencyCode %j",
    async (currencyCode) => {
      configureProject("USD");
      expect(await renderCard(card, { currencyCode })).toContain("$1,234");
    },
  );
});

describe("a KeyValueList with no currency", () => {
  it("writes a money value in the project's currency", async () => {
    configureProject("USD");
    expect(await renderKeyValueList(undefined)).toContain("$1,234.00");
  });

  it("lets the list's own currency win over the project's", async () => {
    configureProject("USD");
    expect(await renderKeyValueList("GBP")).toContain("£1,234.00");
  });
});

describe("a price written without a currency", () => {
  beforeEach(() => {
    vi.stubGlobal("useI18n", () => ({
      locale: ref(LOCALE),
      t: (key: string) => key,
    }));
  });

  it("takes the project's currency from useRegionalFormat", () => {
    configureProject("USD");
    expect(useRegionalFormat().formatPrice(1200)).toBe("$12.00");
  });

  it("lets the price's own currency win over the project's", () => {
    configureProject("USD");
    expect(useRegionalFormat().formatPrice(1200, { currency: "GBP" })).toBe(
      "£12.00",
    );
  });

  it("takes the caller's default for a currency Intl cannot use", () => {
    expect(formatPrice(500, LOCALE, { currency: "dollars" }, "USD")).toBe(
      "$5.00",
    );
  });
});
