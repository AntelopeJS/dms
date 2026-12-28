import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, expect, it, vi } from "vitest";
import SparklineChart from "../layers/dms-ui/app/components/chart/internal/SparklineChart.vue";

afterEach(() => vi.unstubAllGlobals());

it.each([
  { ariaLabel: undefined, announced: "Tendance" },
  { ariaLabel: "Revenus", announced: "Revenus" },
])(
  "announces a sparkline labelled $ariaLabel as $announced (fails when an unlabelled one is an English word for everyone)",
  async ({ ariaLabel, announced }) => {
    vi.stubGlobal("useI18n", () => ({
      t: (key: string) => (key === "dms.chart.trend" ? "Tendance" : key),
    }));
    const html = await renderToString(
      createSSRApp({
        render: () => h(SparklineChart, { values: [1, 3, 2], ariaLabel }),
      }),
    );
    expect(html).toContain(`aria-label="${announced}"`);
  },
);
