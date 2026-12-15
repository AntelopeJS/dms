import { createSSRApp, defineComponent, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChartCard from "../layers/dms-ui/app/components/chart/ChartCard.vue";
import { chartRuntime } from "./helpers/charts-runtime";

const Slot = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

const Icon = defineComponent({
  props: { name: { type: String, required: true } },
  setup: (props) => () => h("i", { "data-icon": props.name }),
});

async function render(
  props: Partial<InstanceType<typeof ChartCard>["$props"]> = {},
) {
  const app = createSSRApp({
    render: () =>
      h(ChartCard, {
        title: "Errors",
        componentId: "card",
        pageId: "p",
        fetchUrl: "/errors",
        ...props,
      }),
  });
  for (const name of ["DmsCardPanel", "USkeleton"]) {
    app.component(name, Slot);
  }
  app.component("UIcon", Icon);
  await chartRuntime(app, { value: 1, series: [] });
  return renderToString(app);
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-US"), t: String }));
});

afterEach(() => vi.unstubAllGlobals());

describe("ChartCard icon", () => {
  it("draws the icon it is given beside its title (fails when the template ignores the prop)", async () => {
    const html = await render({ icon: "i-ph-chart-line" });
    expect(html).toContain('data-icon="i-ph-chart-line"');
  });

  it("draws no icon without one", async () => {
    const html = await render();
    expect(html).not.toContain("data-icon=");
  });
});
