import { describe, expect, it } from "vitest";
import { z } from "zod";
import catalog from "../../docs-data/blocks.json";
import ChartBlock from "../layers/dms-ui/app/components/chart/ChartBlock.vue";

const CHART_COMPONENT = "dms-chart-block";
const declared = Object.keys(
  z.object({ props: z.record(z.string(), z.unknown()) }).parse(ChartBlock)
    .props,
);
const charts = catalog.blocks.filter(
  ({ componentName }) => componentName === CHART_COMPONENT,
);

describe("the options the catalog offers on a chart", () => {
  it.each(charts)(
    "$type offers only options the chart component declares (fails on an option that no code draws)",
    ({ config }) => {
      expect(
        Object.keys(config).filter((option) => !declared.includes(option)),
      ).toEqual([]);
    },
  );
});
