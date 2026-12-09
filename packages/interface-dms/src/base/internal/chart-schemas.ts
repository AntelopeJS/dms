import type { z } from "zod";
import { type BlockSample, RegisterBlockType } from "../block-registry";
import { ChartType } from "../chart-type";
import {
  ChartAreaSchema,
  ChartBarSchema,
  ChartCandlestickSchema,
  ChartColumnSchema,
  ChartDonutSchema,
  ChartHeatmapSchema,
  ChartLineSchema,
  ChartMixedSchema,
  ChartPieSchema,
  ChartRadarSchema,
  ChartRadialBarSchema,
  ChartRangeAreaSchema,
  ChartScatterSchema,
} from "../chart-schemas";
import { CHART_COMPONENT_NAME, CHART_META_BY_TYPE } from "./chart";
import { CHART_SAMPLES } from "./chart-samples";

interface ChartBlockDefinition {
  type: string;
  chartType: ChartType;
  schema: z.ZodTypeAny;
  sample: BlockSample;
}

const CHART_BLOCKS: ChartBlockDefinition[] = [
  {
    type: "ChartLine",
    chartType: ChartType.LINE,
    schema: ChartLineSchema,
    sample: CHART_SAMPLES.ChartLine,
  },
  {
    type: "ChartArea",
    chartType: ChartType.AREA,
    schema: ChartAreaSchema,
    sample: CHART_SAMPLES.ChartArea,
  },
  {
    type: "ChartRangeArea",
    chartType: ChartType.RANGE_AREA,
    schema: ChartRangeAreaSchema,
    sample: CHART_SAMPLES.ChartRangeArea,
  },
  {
    type: "ChartBar",
    chartType: ChartType.BAR,
    schema: ChartBarSchema,
    sample: CHART_SAMPLES.ChartBar,
  },
  {
    type: "ChartColumn",
    chartType: ChartType.COLUMN,
    schema: ChartColumnSchema,
    sample: CHART_SAMPLES.ChartColumn,
  },
  {
    type: "ChartScatter",
    chartType: ChartType.SCATTER,
    schema: ChartScatterSchema,
    sample: CHART_SAMPLES.ChartScatter,
  },
  {
    type: "ChartDonut",
    chartType: ChartType.DONUT,
    schema: ChartDonutSchema,
    sample: CHART_SAMPLES.ChartDonut,
  },
  {
    type: "ChartPie",
    chartType: ChartType.PIE,
    schema: ChartPieSchema,
    sample: CHART_SAMPLES.ChartPie,
  },
  {
    type: "ChartMixed",
    chartType: ChartType.MIXED,
    schema: ChartMixedSchema,
    sample: CHART_SAMPLES.ChartMixed,
  },
  {
    type: "ChartRadar",
    chartType: ChartType.RADAR,
    schema: ChartRadarSchema,
    sample: CHART_SAMPLES.ChartRadar,
  },
  {
    type: "ChartRadialBar",
    chartType: ChartType.RADIAL_BAR,
    schema: ChartRadialBarSchema,
    sample: CHART_SAMPLES.ChartRadialBar,
  },
  {
    type: "ChartHeatmap",
    chartType: ChartType.HEATMAP,
    schema: ChartHeatmapSchema,
    sample: CHART_SAMPLES.ChartHeatmap,
  },
  {
    type: "ChartCandlestick",
    chartType: ChartType.CANDLESTICK,
    schema: ChartCandlestickSchema,
    sample: CHART_SAMPLES.ChartCandlestick,
  },
];

/**
 * Every chart block type, in the order the palette lists them.
 *
 * @internal
 */
export const CHART_BLOCK_TYPES = CHART_BLOCKS.map((block) => block.type);

for (const block of CHART_BLOCKS) {
  const meta = CHART_META_BY_TYPE[block.chartType];
  RegisterBlockType({
    type: block.type,
    componentName: CHART_COMPONENT_NAME,
    schema: block.schema,
    sample: block.sample,
    fixedOptions: { type: block.chartType },
    meta: {
      name: meta.name,
      icon: meta.icon,
      description: `Chart rendered as ${block.chartType}.`,
      group: "visualization",
      level: "molecule",
      madeOf: ["card"],
    },
  });
}
