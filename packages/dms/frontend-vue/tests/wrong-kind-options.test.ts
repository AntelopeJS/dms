// @vitest-environment jsdom
import { createSSRApp, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import KpiCard from "../layers/dms-ui/app/components/kpi/KpiCard.vue";
import {
  extraRuntime,
  provideExtraRuntime,
  registerTextBoundaries,
} from "./helpers/chart-extra-runtime";

async function render(props: Record<string, string | number>) {
  const app = createSSRApp({
    render: () =>
      h(KpiCard, {
        title: "Approvals",
        componentId: "kpi",
        pageId: "page",
        staticValue: 4,
        ...props,
      }),
  });
  provideExtraRuntime(app, true);
  registerTextBoundaries(app);
  return renderToString(app);
}

beforeEach(async () => {
  await extraRuntime(async () => null);
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB"), t: String }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a KPI card whose spec writes an option of the wrong kind", () => {
  it.each(["title", "description", "icon", "compareLabel", "currencyCode"])(
    "draws without a throw when %s is a number",
    async (option) => {
      await expect(render({ [option]: 1 })).resolves.toContain("KpiCard");
    },
  );

  it("draws the other options of a card whose title is a number", async () => {
    const html = await render({ title: 1, description: "Requests allowed" });
    expect(html).toContain("Requests allowed");
  });
});
