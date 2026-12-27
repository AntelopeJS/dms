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

/** Whether the chart draws `autoYRange`, and the stroke of one of its series. */
const DRAWN: Array<[type: string, autoYRange: boolean, stroke: boolean]> = [
  ["ChartArea", true, true],
  ["ChartBar", true, true],
  ["ChartCandlestick", true, true],
  ["ChartColumn", true, true],
  ["ChartHeatmap", false, false],
  ["ChartLine", true, true],
  ["ChartMixed", true, true],
  ["ChartRadar", true, false],
  ["ChartRangeArea", true, true],
  ["ChartScatter", true, false],
];

const seriesFields = z.object({
  items: z.object({ properties: z.record(z.string(), z.unknown()) }),
});

describe("the options of a chart the catalog offers when the chart draws them", () => {
  it.each(DRAWN)(
    "%s: autoYRange %s, series stroke %s (fails on a schema that omits a drawn option or offers one that does not draw)",
    (type, autoYRange, stroke) => {
      const config = z
        .record(z.string(), z.unknown())
        .parse(charts.find((chart) => chart.type === type)?.config);
      const series = Object.keys(
        seriesFields.parse(config.staticDataset).items.properties,
      );
      expect(Object.hasOwn(config, "autoYRange")).toBe(autoYRange);
      expect(series.includes("strokeWidth")).toBe(stroke);
      expect(series.includes("strokeDashArray")).toBe(stroke);
    },
  );
});
