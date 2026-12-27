import assert from "node:assert/strict";
import { test } from "node:test";
import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { PageMetadata } from "@antelopejs/interface-dms/page";
import { CHART_OPTION_FEATURES } from "../feature-index/blocks-charts";
import { PageChartAdvanced } from "./advanced/page";
import { PageChartCircular } from "./circular/page";
import { PageDashboardShowcase } from "./dashboard/page";
import { PageChartMetrics } from "./metrics/page";
import { PageChartMultiScope } from "./multi-scope/page";
import { PageChartOptions } from "./options/page";
import { PageChartStaticData } from "./static-data/page";
import { PageChartXY } from "./xy/page";

/** The demo pages of the chart options, by the path the feature index gives them. */
const PAGES = new Map<string, ControllerClass>([
  ["/charts/chart-advanced", PageChartAdvanced],
  ["/charts/chart-circular", PageChartCircular],
  ["/charts/chart-dashboard", PageDashboardShowcase],
  ["/charts/chart-metrics", PageChartMetrics],
  ["/charts/chart-multi-scope", PageChartMultiScope],
  ["/charts/chart-options", PageChartOptions],
  ["/charts/chart-static", PageChartStaticData],
  ["/charts/chart-xy", PageChartXY],
]);

/** The JSON of every block a page declares, with the blocks inside them. */
function blocksOf(page: ControllerClass): string {
  return Object.values(GetMetadata(page, PageMetadata).components)
    .map((block) => JSON.stringify(block.serializeSync()))
    .join();
}

/** The options and values an entry's API names, leaving out its quoted examples. */
function optionsOf(api: string): string[] {
  return api.replace(/"[^"]*"/g, "").match(/(?<![\w.])[a-z]\w*/g) ?? [];
}

/** Resolves when every case has run. */
export const settled = Promise.all(
  CHART_OPTION_FEATURES.map(({ feature, api, demo }) =>
    test(`the page of "${feature}" sets the options it names; fails when the index links a page that sets none`, () => {
      const page = PAGES.get(demo);
      assert.ok(page, `no page listed for ${demo}`);
      const blocks = blocksOf(page);
      const missing = optionsOf(api).filter(
        (option) => !blocks.includes(`"${option}"`),
      );
      assert.deepEqual(missing, []);
    }),
  ),
);
