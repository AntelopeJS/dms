import { type Component, ComponentBuilder } from "../component";
import { z } from "zod";
import {
  type BlockOptionsFor,
  RegisterBlockType,
  requiredOpaqueOption,
  ui,
} from "./block-registry";
import { VALUE_FORMATS, type ValueFormat, type ValuePrecision } from "./chart";
import { CHART_BLOCK_TYPES } from "./internal/chart-schemas";
import { blockMoneyUnitOption, blockRealtimeTopicOption } from "./display";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";
import type { BaseComponentProps, EnumOption, MoneyUnit } from "./types";
import { HttpMethod } from "./types/http";

/**
 * The options of the card, without the chart it wraps. Its `fetchUrl` answers
 * `{ value?, delta?, previousValue?, series, comparisonSeries? }`: the headline
 * figures and the series its chart draws.
 */
export interface ChartCardProps extends BaseComponentProps {
  /**
   * Heading of the card, and the block's name. A `$`-prefixed i18n key is
   * translated.
   */
  title: string;
  /** Small line under the headline, shown only when there is no "vs" figure. */
  description?: string;
  /** Drawn before the title. The card has no icon without it. */
  icon?: string;
  /**
   * Where the data is read from. `{{params.X}}` and `{{query.X}}` name the
   * page URL, as in `BlockItemsSource.fetchUrl`.
   */
  fetchUrl?: string;
  /** Defaults to `GET`. */
  fetchUrlMethod?: EnumOption<HttpMethod>;
  /**
   * Id of the `PeriodSelector` the card follows. `fetchUrl` is requested with
   * its period, and again on each change.
   */
  periodScope?: string;
  /**
   * Topics the backend publishes on (`PublishMessage`) when the data moves:
   * the card reads `fetchUrl` again on each event, keeping what it shows,
   * through the page's `live` gate. The page registers them.
   */
  realtimeTopic?: string | string[];
  /**
   * How the headline, the value axis and the tooltip write a number. Defaults
   * to `compact`.
   */
  valueFormat?: ValueFormat;
  /**
   * ISO 4217 code of the amount ("USD"). Defaults to the project's currency:
   * `currency` of the DMS module config, EUR when it sets none.
   */
  currencyCode?: string;
  /**
   * How the series and the headline store an amount when `valueFormat` is
   * `"currency"` (see {@link MoneyUnit}): `"minor"` by default, so 4821000
   * reads "€48,210", on the axis and in the tooltip too; `"major"` reads
   * 48210 the same way. The card passes it to its charts.
   */
  unit?: MoneyUnit;
  /**
   * Also applies to the "vs" figure, and to the chart's value axis and tooltip.
   */
  valuePrecision?: ValuePrecision;
  /**
   * Shows the change the route answers as `delta`. Defaults to `true`; nothing
   * shows while no comparison is selected.
   */
  showDelta?: boolean;
  /**
   * Treat an increase as bad, for a metric where lower is better (errors,
   * latency): a rising delta shows in the error colour, a falling one in the
   * success colour. The arrow still follows the raw direction.
   */
  invert?: boolean;
  /**
   * The card's own legend, "Period" and "Comparison" in its head, drawn when
   * the route answers a comparison. Defaults to `true`.
   */
  showLegend?: boolean;
  /**
   * The legend of the chart the card wraps, naming each of its series
   * ("Average", "p95"), placed by the chart's `legendPosition`. Off by
   * default: a card's single series is named by its title.
   */
  showSeriesLegend?: boolean;
  /**
   * The legend's name for the current period. Defaults to "Period", in the
   * reader's language.
   */
  primaryLabel?: string;
  /**
   * The legend's name for the comparison series. Optional: with a
   * `periodScope`, it names the comparison its selector applies ("Previous
   * year"), else "Comparison". With no comparison selected, the card draws no
   * change, no "vs" figure and no comparison series.
   */
  comparisonLabel?: string;
}

/** What `ChartCard` takes: the options of the card and the chart it wraps. */
export interface ChartCardBuilderOptions extends ChartCardProps {
  /**
   * A chart block, such as `ChartArea()`. The card gives it its series, its
   * value format, its currency and its unit, so the chart's own `fetchUrl` is
   * not read. It is the child `chart` of the card, with a permission of its
   * own.
   */
  chart: Component;
}

const CHART_CARD_COMPONENT_NAME = "dms-chart-card";
const NESTED_CHART_ID = "chart";
/**
 * What a chart inside a card never reads of its own: the card fetches the
 * series it draws, heads it, and keeps its legend.
 */
const CARD_SUPPLIED_CHART_OPTIONS = [
  "title",
  "description",
  "showLegend",
  "fetchUrl",
  "fetchUrlMethod",
  "periodScope",
  "realtimeTopic",
];

/**
 * `options` is optional because a page is written as it is built: the editor
 * places a block before anything is configured, and writes that as the bare
 * call `ChartCard()`. A page under construction has to compile — it is typechecked
 * on every edit — so a block with nothing set yet has to be a legal call.
 *
 * @docsApi
 */
export function ChartCard(
  options?: ChartCardBuilderOptions,
): ComponentBuilder<ChartCardProps> {
  const builder = new ComponentBuilder<ChartCardProps>(
    CHART_CARD_COMPONENT_NAME,
  )
    .options(options && cardProps(options))
    .meta({
      name: options?.title || "Chart card",
      icon: options?.icon || "i-ph-chart-line",
    });
  return attachRealtimeTopicsHook(
    options?.chart ? builder.child(NESTED_CHART_ID, options.chart) : builder,
    options?.realtimeTopic,
  );
}

/** The card's own options: the builder's, without the chart it wraps. */
function cardProps({
  chart: _chart,
  ...props
}: ChartCardBuilderOptions): ChartCardProps {
  return props;
}

/** The options `ChartCard` accepts, including the chart it wraps. */
export const ChartCardSchema = z.object({
  title: ui(z.string().describe("Card heading."), {
    label: "Title",
    group: "content",
  }),
  description: ui(
    z
      .string()
      .optional()
      .describe(
        "Small line under the figure, shown only when there is no comparison figure.",
      ),
    {
      label: "Description",
      group: "content",
      widget: "textarea",
    },
  ),
  icon: ui(
    z
      .string()
      .optional()
      .describe("The icon before the title; none is drawn when left out."),
    {
      label: "Icon",
      group: "appearance",
      widget: "icon",
    },
  ),
  chart: ui(
    requiredOpaqueOption<Component>().describe("The chart the card draws."),
    {
      label: "Chart",
      group: "data",
      widget: "block",
      blockTypes: CHART_BLOCK_TYPES,
      supplies: CARD_SUPPLIED_CHART_OPTIONS,
    },
  ),
  fetchUrl: ui(
    z
      .string()
      .optional()
      .describe(
        "Where the card reads its figure and the series of its chart from.",
      ),
    {
      label: "Data source",
      group: "data",
      widget: "dataSource",
      // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- Published BlockOptionUi property controls source compatibility and cannot be renamed.
      responseShape: "card",
      periodOption: "periodScope",
    },
  ),
  fetchUrlMethod: ui(
    z
      .nativeEnum(HttpMethod)
      .optional()
      .describe(
        "HTTP method of the request to the data source; GET when left out.",
      ),
    {
      label: "HTTP method",
      group: "advanced",
      widget: "select",
    },
  ),
  periodScope: ui(
    z
      .string()
      .optional()
      .describe("Id of the PeriodSelector driving this card."),
    {
      label: "Period scope",
      group: "advanced",
    },
  ),
  realtimeTopic: blockRealtimeTopicOption(),
  valueFormat: ui(
    z
      .enum(VALUE_FORMATS)
      .optional()
      .describe(
        "How the figure, the value axis and the tooltip write a number; compact (48.2K) when left out.",
      ),
    {
      label: "Value format",
      group: "appearance",
      widget: "segmented",
    },
  ),
  currencyCode: ui(
    z
      .string()
      .optional()
      .describe(
        "The currency, as a three-letter code such as EUR, when the value is an amount. Defaults to the project's currency.",
      ),
    { label: "Currency", group: "appearance" },
  ),
  unit: blockMoneyUnitOption(),
  showDelta: ui(
    z
      .boolean()
      .default(true)
      .describe("Shows the change against the comparison period."),
    {
      label: "Show variation",
      group: "appearance",
      widget: "switch",
    },
  ),
  invert: ui(
    z
      .boolean()
      .optional()
      .describe("Treat a falling value as the good outcome."),
    { label: "Invert variation", group: "behavior", widget: "switch" },
  ),
  showLegend: ui(
    z
      .boolean()
      .default(true)
      .describe(
        "Names the current and the comparison period at the top of the card, when there is a comparison.",
      ),
    {
      label: "Show legend",
      group: "appearance",
      widget: "switch",
    },
  ),
  showSeriesLegend: ui(
    z.boolean().optional().describe("Name each series of the chart."),
    { label: "Show series legend", group: "appearance", widget: "switch" },
  ),
  primaryLabel: ui(
    z
      .string()
      .optional()
      .describe(
        'The legend\'s name for the current period; "Period" when left out.',
      ),
    {
      label: "Series label",
      group: "content",
    },
  ),
  comparisonLabel: ui(
    z
      .string()
      .optional()
      .describe(
        "The legend's name for the comparison series; follows the period selector's comparison when left out.",
      ),
    {
      label: "Comparison label",
      group: "content",
    },
  ),
}) satisfies BlockOptionsFor<ChartCardBuilderOptions>;

const CHART_CARD_SAMPLE_DAYS = [
  "2026-01-05",
  "2026-01-06",
  "2026-01-07",
  "2026-01-08",
  "2026-01-09",
  "2026-01-10",
  "2026-01-11",
];

function sampleSeries(name: string, values: number[]) {
  return {
    name,
    data: CHART_CARD_SAMPLE_DAYS.map((day, index) => ({
      x: `${day}T00:00:00.000Z`,
      y: values[index],
    })),
  };
}

const CHART_CARD_SAMPLE_OPTIONS = {
  title: "Revenue",
  icon: "i-ph-chart-line-up",
  valueFormat: "currency",
  currencyCode: "EUR",
  fetchUrl: "fixture:revenue",
};

const CHART_CARD_COMPARISON_OPTIONS = {
  ...CHART_CARD_SAMPLE_OPTIONS,
  primaryLabel: "This week",
  comparisonLabel: "Last week",
};

const CHART_CARD_SAMPLE_CHART = {
  id: "chart",
  type: "ChartArea",
  options: { xaxisType: "datetime", smooth: true, comparisonStyle: "dashed" },
};

const CHART_CARD_SAMPLE_FIXTURE = {
  value: 4821000,
  previousValue: 4290000,
  delta: 12.4,
  series: [
    sampleSeries(
      "Revenue",
      [580000, 640000, 610000, 720000, 685000, 746000, 840000],
    ),
  ],
  comparisonSeries: [
    sampleSeries(
      "Last week",
      [520000, 560000, 590000, 610000, 640000, 660000, 710000],
    ),
  ],
};

RegisterBlockType({
  type: "ChartCard",
  componentName: CHART_CARD_COMPONENT_NAME,
  schema: ChartCardSchema,
  meta: {
    name: "Chart card",
    icon: "i-ph-chart-line",
    description: "Framed chart with its headline value and comparison.",
    group: "visualization",
    level: "organism",
    madeOf: ["card", ...CHART_BLOCK_TYPES],
  },
  sample: {
    label: "Comparison",
    options: CHART_CARD_COMPARISON_OPTIONS,
    children: [CHART_CARD_SAMPLE_CHART],
    fixtures: { revenue: CHART_CARD_SAMPLE_FIXTURE },
    variants: [
      {
        id: "description",
        label: "Description",
        options: {
          ...CHART_CARD_SAMPLE_OPTIONS,
          description: "Net of refunds, over the last 7 days",
        },
        children: [
          {
            ...CHART_CARD_SAMPLE_CHART,
            options: { xaxisType: "datetime", smooth: true },
          },
        ],
        fixtures: {
          revenue: {
            value: CHART_CARD_SAMPLE_FIXTURE.value,
            delta: CHART_CARD_SAMPLE_FIXTURE.delta,
            series: CHART_CARD_SAMPLE_FIXTURE.series,
          },
        },
      },
      {
        id: "loading",
        label: "Loading",
        loading: true,
        options: CHART_CARD_COMPARISON_OPTIONS,
        children: [CHART_CARD_SAMPLE_CHART],
        fixtures: { revenue: CHART_CARD_SAMPLE_FIXTURE },
      },
    ],
  },
});
