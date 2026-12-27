import { ComponentBuilder } from "../component";
import { z } from "zod";
import {
  type BlockOptionsFor,
  narrowString,
  RegisterBlockType,
  ui,
} from "./block-registry";
import { blockMoneyUnitOption, blockRealtimeTopicOption } from "./display";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";
import {
  type ChartColorValue,
  VALUE_FORMATS,
  type ValueFormat,
  type ValuePrecision,
} from "./chart";
import { toneEnum } from "./internal/display";
import type { BaseComponentProps, EnumOption, MoneyUnit } from "./types";
import { HttpMethod } from "./types/http";
import { TONES, type Tone } from "./types/tone";

/**
 * The options `KpiCard` takes. Its `fetchUrl` answers
 * `{ value?, delta?, previousValue?, sparkline?, caption? }`; a non-empty
 * `caption` shows in place of `description` and `compareLabel`.
 */
export interface KpiCardProps extends BaseComponentProps {
  /**
   * Heading of the card, and the block's name. A `$`-prefixed i18n key is
   * translated.
   */
  title: string;
  /**
   * "stat" = compact DMS look: mono uppercase label, bare icon. It has no
   * line under the figure, so `description`, `compareLabel` and the `caption`
   * of the answer do not show.
   */
  variant?: "default" | "stat";
  /**
   * Line under the value. `compareLabel` takes its place while a comparison
   * shows.
   */
  description?: string;
  /** Defaults to `i-ph-chart-bar`. */
  icon?: string;
  /**
   * Tints the whole card in the tone's colour: its surface, its border and,
   * in the default variant, its icon. The stat variant also draws its icon
   * well in the tone. Absent, the card is not tinted.
   */
  tone?: Tone;
  /**
   * Where the data is read from. `{{params.X}}` and `{{query.X}}` name the
   * page URL, as in `BlockItemsSource.fetchUrl`.
   */
  fetchUrl?: string;
  /** Defaults to `GET`. */
  fetchUrlMethod?: EnumOption<HttpMethod>;
  /**
   * Id of the `PeriodSelector` driving the card. The comparison it selects
   * names the card's change ("vs previous year"), and "no comparison" hides
   * the change, the comparison value and the comparison label.
   */
  periodScope?: string;
  /**
   * Topics the backend publishes on (`PublishMessage`) when the figure moves:
   * the card reads `fetchUrl` again on each event, keeping what it shows,
   * through the page's `live` gate. The page registers them.
   */
  realtimeTopic?: string | string[];
  /** Defaults to `compact`. */
  valueFormat?: ValueFormat;
  /**
   * ISO 4217 code of the amount ("USD"). Defaults to the project's currency:
   * `currency` of the DMS module config, EUR when it sets none.
   */
  currencyCode?: string;
  /**
   * How the figures store an amount when `valueFormat` is `"currency"` (see
   * {@link MoneyUnit}): `"minor"` by default, so 4821000 reads "€48,210";
   * `"major"` reads 48210 the same way.
   */
  unit?: MoneyUnit;
  /** Also applies to the "vs" figure. */
  valuePrecision?: ValuePrecision;
  /**
   * Shows the change the route answers as `delta`. Defaults to `true`; nothing
   * shows while no comparison is selected.
   */
  showDelta?: boolean;
  /**
   * Shows the figure the value is compared against ("vs €42,900"), formatted
   * as the value, when the data carries `previousValue`. Defaults to `true`;
   * `false` keeps a card compact.
   */
  showPreviousValue?: boolean;
  /**
   * Draws the `sparkline` of the data beside the change. Defaults to `false`.
   */
  showSparkline?: boolean;
  /**
   * `auto`, the default, follows the change, or the slope of the line when
   * there is none: `primary` when it improves, `error` when it worsens,
   * `neutral` when it is flat.
   */
  sparklineAccent?: ChartColorValue | "auto";
  /**
   * Treat an increase as bad, for a metric where lower is better (errors,
   * latency): a rising delta shows in the error colour, a falling one in the
   * success colour. The `auto` sparkline colour follows.
   */
  invert?: boolean;
  /**
   * The caption of the change. Optional: a card with a `periodScope` and no
   * `description` names the comparison its selector applies on its own, so
   * set it only for a wording of your own. Shown with the change only:
   * without a comparison, `description` shows in its place.
   */
  compareLabel?: string;
  /**
   * Shown when `fetchUrl` is not set. The other `static*` options are read only
   * when this one is set.
   */
  staticValue?: number;
  /** The change in percent, as a fetched `delta`: 12.5 reads +12.5 %. */
  staticDelta?: number;
  /** The figure compared against, as a fetched `previousValue`. */
  staticPreviousValue?: number;
  /** Points of the sparkline, oldest first. `showSparkline` draws it. */
  staticSparkline?: number[];
}

const KPI_CARD_COMPONENT_NAME = "dms-kpi-card";

/**
 * `options` is optional because a page is written as it is built: the editor
 * places a block before anything is configured, and writes that as the bare
 * call `KpiCard()`. A page under construction has to compile — it is typechecked
 * on every edit — so a block with nothing set yet has to be a legal call.
 *
 * @docsApi
 */
export function KpiCard(
  options?: KpiCardProps,
): ComponentBuilder<KpiCardProps> {
  return attachRealtimeTopicsHook(
    new ComponentBuilder<KpiCardProps>(KPI_CARD_COMPONENT_NAME)
      .options(options && { ...options })
      .meta({
        name: options?.title || "KPI card",
        icon: options?.icon || "i-ph-trend-up",
      }),
    options?.realtimeTopic,
  );
}

/** The options `KpiCard` accepts. */
export const KpiCardSchema = z.object({
  title: ui(z.string().describe("Card heading."), {
    label: "Title",
    group: "content",
  }),
  description: ui(
    z.string().optional().describe("Secondary line under the value."),
    { label: "Description", group: "content", widget: "textarea" },
  ),
  icon: ui(z.string().optional().describe("The icon shown on the card."), {
    label: "Icon",
    group: "appearance",
    widget: "icon",
  }),
  tone: ui(
    toneEnum(TONES)
      .optional()
      .describe("Tints the whole card in this tone; no tone leaves it plain."),
    { label: "Tone", group: "appearance", widget: "select" },
  ),
  variant: ui(
    z
      .enum(["default", "stat"])
      .optional()
      .describe("Stat draws the card in a compact style."),
    { label: "Variant", group: "appearance", widget: "segmented" },
  ),
  fetchUrl: ui(
    z.string().optional().describe("Where the card reads its value from."),
    {
      label: "Data source",
      group: "data",
      widget: "dataSource",
      // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- Published BlockOptionUi property controls source compatibility and cannot be renamed.
      responseShape: "value",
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
    { label: "Period scope", group: "advanced" },
  ),
  realtimeTopic: blockRealtimeTopicOption(),
  valueFormat: ui(
    z
      .enum(VALUE_FORMATS)
      .optional()
      .describe("How the value is written; compact (48.2K) when left out."),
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
      .optional()
      .describe(
        "Shows the change against the comparison period; on when left out.",
      ),
    {
      label: "Show variation",
      group: "appearance",
      widget: "switch",
    },
  ),
  showPreviousValue: ui(
    z
      .boolean()
      .optional()
      .describe("Show the figure the value is compared against."),
    { label: "Show comparison value", group: "appearance", widget: "switch" },
  ),
  showSparkline: ui(
    z
      .boolean()
      .optional()
      .describe("Draws the recent values as a small line; off when left out."),
    {
      label: "Show sparkline",
      group: "appearance",
      widget: "switch",
    },
  ),
  sparklineAccent: ui(
    narrowString<ChartColorValue | "auto">()
      .optional()
      .describe(
        "Colour of the small line. Auto, the default, turns it to the error colour when the value worsens.",
      ),
    {
      label: "Sparkline colour",
      group: "appearance",
      widget: "color",
    },
  ),
  invert: ui(
    z
      .boolean()
      .optional()
      .describe("Treat a falling value as the good outcome."),
    { label: "Invert variation", group: "behavior", widget: "switch" },
  ),
  compareLabel: ui(
    z
      .string()
      .optional()
      .describe(
        "Caption of the variation; follows the period selector's comparison when empty.",
      ),
    { label: "Comparison label", group: "content" },
  ),
  staticValue: ui(
    z.number().optional().describe("Value shown when no data source is set."),
    { label: "Static value", group: "advanced", widget: "number" },
  ),
  staticDelta: ui(
    z
      .number()
      .optional()
      .describe("The change in percent, such as 12.5; needs a static value."),
    {
      label: "Static variation",
      group: "advanced",
      widget: "number",
    },
  ),
  staticPreviousValue: ui(
    z
      .number()
      .optional()
      .describe(
        "The figure the static value is compared against; needs a static value.",
      ),
    {
      label: "Static comparison value",
      group: "advanced",
      widget: "number",
    },
  ),
  staticSparkline: ui(
    z
      .array(z.number())
      .optional()
      .describe(
        "Points of the small line, oldest first; needs a static value.",
      ),
    {
      label: "Static sparkline",
      group: "advanced",
      widget: "json",
    },
  ),
}) satisfies BlockOptionsFor<KpiCardProps>;

const KPI_CARD_SAMPLE_OPTIONS = {
  title: "Revenue",
  icon: "i-ph-currency-eur",
  staticValue: 4821000,
  staticDelta: 12.4,
  staticPreviousValue: 4290000,
  compareLabel: "vs last month",
  valueFormat: "currency",
  currencyCode: "EUR",
  showSparkline: true,
  staticSparkline: [32, 38, 35, 44, 41, 49, 52],
};

RegisterBlockType({
  type: "KpiCard",
  componentName: KPI_CARD_COMPONENT_NAME,
  schema: KpiCardSchema,
  meta: {
    name: "KPI card",
    icon: "i-ph-trend-up",
    description: "Single headline figure with its variation.",
    group: "visualization",
    level: "molecule",
    madeOf: ["card"],
  },
  sample: {
    label: "Default",
    options: KPI_CARD_SAMPLE_OPTIONS,
    variants: [
      {
        id: "stat",
        label: "Stat",
        options: {
          title: "Error rate",
          variant: "stat",
          icon: "i-ph-warning-circle",
          staticValue: 1.8,
          staticDelta: -8.1,
          staticPreviousValue: 2,
          valueFormat: "percent",
          showSparkline: true,
          staticSparkline: [2.6, 2.4, 2.5, 2.2, 2.1, 1.9, 1.8],
          invert: true,
        },
      },
      {
        id: "empty",
        label: "Empty",
        options: {
          title: KPI_CARD_SAMPLE_OPTIONS.title,
          icon: KPI_CARD_SAMPLE_OPTIONS.icon,
          valueFormat: KPI_CARD_SAMPLE_OPTIONS.valueFormat,
          showSparkline: true,
        },
      },
    ],
  },
});
