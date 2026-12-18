import { createSSRApp, defineComponent, h, ref, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import KpiCard from "../layers/dms-ui/app/components/kpi/KpiCard.vue";
import StatGroup from "../layers/dms-ui/app/components/stat-group/StatGroup.vue";

const Slot = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

const STAT_CARD = 'class="dms-card flex items-center gap-3.5 px-4 py-3.5';
const STAT_VALUE =
  "text-highlighted font-data text-xl leading-none font-semibold tracking-tight tabular-nums";

type StatProps =
  | InstanceType<typeof KpiCard>["$props"]
  | InstanceType<typeof StatGroup>["$props"];

async function render(component: Component, props: StatProps) {
  const app = createSSRApp({ render: () => h(component, props) });
  for (const name of ["DmsCardPanel", "UIcon", "USkeleton", "UButton"]) {
    app.component(name, Slot);
  }
  return renderToString(app);
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB"), t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useComponentEvent", () => ({}));
  vi.stubGlobal("useWatch", () => ({ state: ref({}) }));
});

afterEach(() => vi.unstubAllGlobals());

describe("the compact stat card", () => {
  it("is the same cell in a stat KPI card and a StatGroup of cards", async () => {
    const kpi = await render(KpiCard, {
      title: "Installed",
      icon: "i-ph-package",
      variant: "stat",
      componentId: "kpi",
      pageId: "page",
      staticValue: 12,
    });
    const group = await render(StatGroup, {
      layout: "cards",
      items: [{ icon: "i-ph-package", eyebrow: "Installed", value: "12" }],
    });
    for (const html of [kpi, group]) {
      expect(html).toContain(STAT_CARD);
      expect(html).toContain(STAT_VALUE);
      expect(html).toContain("Installed");
    }
  });
});
