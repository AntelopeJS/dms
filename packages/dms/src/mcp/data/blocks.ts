import {
  type BlockRead,
  type BlockReadRows,
  type BlockTypeDescriptor,
  ListBlockTypes,
} from "@antelopejs/interface-dms/base/block-registry";
import { MONEY_UNITS } from "@antelopejs/interface-dms/base/types/money";
import { z } from "zod";
import { getConfig } from "../../config";
import { ownValue } from "../../utils/own-value";
import { type JsonObject, JsonObjectSchema } from "../json";
import { PERIOD_SELECTOR_COMPONENT_NAME, SOURCE_URL_TOKEN } from "./constants";
import type { DataRow } from "./datasets";
import type { DataColumn, DataTable } from "./layouts";

const DEFAULT_CURRENCY = "EUR";
const METHOD_OPTION_SUFFIX = "Method";
const READ_METHOD = "get";
const SERIES_TABLE_SUFFIX = ".series";

const FIGURE_ROWS: BlockReadRows = {
  fields: [
    { field: "value", header: "Value", type: "number" },
    { field: "previousValue", header: "Previous value", type: "number" },
    { field: "delta", header: "Change in percent", type: "number" },
    { field: "sparkline", header: "Trend" },
    { field: "caption", header: "Caption", type: "string" },
  ],
};

const ITEM_ROWS: BlockReadRows = {
  list: "items",
  fields: [
    { field: "id", header: "Id" },
    { field: "title", header: "Title", type: "string" },
    { field: "description", header: "Description", type: "string" },
    { field: "value", header: "Value", type: "number" },
    { field: "valueLabel", header: "Value as written", type: "string" },
    { field: "delta", header: "Change in percent", type: "number" },
    { field: "sparkline", header: "Trend" },
  ],
};

const SERIES_FIELDS: BlockReadRows["fields"] = [
  { field: "series", header: "Series", type: "string" },
  { field: "isComparison", header: "Comparison period", type: "boolean" },
  { field: "x", header: "Group" },
  { field: "y", header: "Value", type: "number" },
  { field: "label", header: "Label", type: "string" },
];

/** How a block's answer turns into rows: its points, one row each, or the rows it names. */
export type BlockArrangement = "series" | BlockReadRows;

export interface FigureFormat {
  format: string;
  /** `minor` when an amount is stored in cents: 4821000 shows as 48,210. */
  unit?: (typeof MONEY_UNITS)[number];
  currency?: string;
}

/** Why no agent reads a block, told to the agent. */
export interface BlockRefusal {
  reason: string;
  detail: string;
}

/** The period a page's selector opens on: the member may have picked another. */
export interface DefaultPeriod {
  preset?: string;
  comparison?: string;
}

/** The block a table of figures stands for: what the page shows, and how its answer reads as rows. */
export interface DataBlock {
  type: string;
  description?: string;
  arrangement: BlockArrangement;
  figures?: FigureFormat;
  period?: DefaultPeriod;
  refusal?: BlockRefusal;
}

const FormatOptionsSchema = z.object({
  title: z.string().optional().catch(undefined),
  label: z.string().optional().catch(undefined),
  valueFormat: z.string().optional().catch(undefined),
  unit: z.enum(MONEY_UNITS).optional().catch(undefined),
  currencyCode: z.string().optional().catch(undefined),
  periodScope: z.string().optional().catch(undefined),
});

const PeriodSelectorSchema = z.object({
  componentName: z.literal(PERIOD_SELECTOR_COMPONENT_NAME),
  options: z.object({
    id: z.string(),
    defaultPreset: z.string().optional().catch(undefined),
    defaultComparison: z.string().optional().catch(undefined),
  }),
});

/** The period selectors a page shows the member, by the scope id its blocks name. */
export type PeriodSelectors = ReadonlyMap<string, DefaultPeriod>;

export function periodSelectorOf(
  component: unknown,
): [scope: string, period: DefaultPeriod] | undefined {
  const parsed = PeriodSelectorSchema.safeParse(component).data;
  if (parsed === undefined) return undefined;
  const { id, defaultPreset, defaultComparison } = parsed.options;
  return [id, { preset: defaultPreset, comparison: defaultComparison }];
}

function blockTypeOf(
  componentName: string,
  options: JsonObject,
): BlockTypeDescriptor | undefined {
  return ListBlockTypes().find(
    (type) =>
      type.componentName === componentName &&
      Object.entries(type.fixedOptions ?? {}).every(
        ([name, value]) => ownValue(options, name) === value,
      ),
  );
}

/** What a block type declares to be read, or what its source option's response tells. */
function readOf(type: BlockTypeDescriptor): BlockRead | undefined {
  if (type.read !== undefined) return type.read;
  for (const [option, { ui }] of Object.entries(type.config)) {
    if (ui?.responseShape !== undefined) {
      return { source: { option }, answer: ui.responseShape };
    }
  }
  return undefined;
}

/**
 * The arrangements of a block's answer that the page shows the member, each a
 * table of its own. A card holds its figure, and the points of its chart
 * unless the member's role leaves that chart out of the card.
 */
function arrangementsOf(
  { answer }: BlockRead,
  children: unknown,
): Array<[suffix: string, arrangement: BlockArrangement]> {
  if (answer === "value") return [["", FIGURE_ROWS]];
  if (answer === "items") return [["", ITEM_ROWS]];
  if (answer === "series") return [["", "series"]];
  if (answer === "card") {
    const hasChart = ChildrenSchema.safeParse(children).success;
    return hasChart
      ? [
          ["", FIGURE_ROWS],
          [SERIES_TABLE_SUFFIX, "series"],
        ]
      : [["", FIGURE_ROWS]];
  }
  return [["", answer]];
}

function columnsOf(arrangement: BlockArrangement): DataColumn[] {
  const fields = arrangement === "series" ? SERIES_FIELDS : arrangement.fields;
  return fields.map(({ field, header, type }) => ({
    field,
    header: header ?? field,
    type,
    sortable: false,
    filterModes: [],
  }));
}

function figureFormatOf({
  valueFormat,
  unit,
  currencyCode,
}: z.infer<typeof FormatOptionsSchema>): FigureFormat | undefined {
  if (valueFormat === undefined) return undefined;
  if (valueFormat !== "currency") return { format: valueFormat };
  return {
    format: valueFormat,
    unit: unit ?? "minor",
    currency: currencyCode ?? getConfig().currency ?? DEFAULT_CURRENCY,
  };
}

function sourceOf(
  source: BlockRead["source"],
  options: JsonObject,
): { fetchUrl: string; method: string } | undefined {
  if ("url" in source) return { fetchUrl: source.url, method: READ_METHOD };
  const fetchUrl = z
    .string()
    .min(1)
    .safeParse(ownValue(options, source.option)).data;
  if (fetchUrl === undefined) return undefined;
  const method = z
    .string()
    .safeParse(
      ownValue(options, `${source.option}${METHOD_OPTION_SUFFIX}`),
    ).data;
  return { fetchUrl, method: method ?? READ_METHOD };
}

function sourceRefusal(
  fetchUrl: string,
  method: string,
): BlockRefusal | undefined {
  if (method.toLowerCase() !== READ_METHOD) {
    return {
      reason: "not_a_read",
      detail: `This block sends its route a ${method.toUpperCase()} request, and the data tools only read: tell the user to look at it on the page.`,
    };
  }
  if (fetchUrl.includes(SOURCE_URL_TOKEN)) {
    return {
      reason: "page_url",
      detail:
        "This block's route depends on the page's URL, which the data tools do not open: tell the user to look at it on the page.",
    };
  }
  return undefined;
}

interface ServedBlock {
  componentName?: unknown;
  options?: unknown;
  children?: unknown;
}

const ChildrenSchema = z.array(z.unknown()).min(1);

function registered(component: ServedBlock) {
  const name = z.string().safeParse(component.componentName).data;
  const options = JsonObjectSchema.safeParse(component.options ?? {}).data;
  if (name === undefined || options === undefined) return undefined;
  const type = blockTypeOf(name, options);
  const read = type && readOf(type);
  return read && { type, read, options };
}

/** Whether the component is a card, which fetches the points its chart draws: the chart's own source is never read. */
export function drawsForItsChildren(component: ServedBlock): boolean {
  return registered(component)?.read.answer === "card";
}

/**
 * The tables standing for a block of a page served to the member: none for a
 * component whose block type is not read, or that shows only what its options
 * hold.
 */
export function blockTables(
  id: string,
  component: ServedBlock,
  periods: PeriodSelectors,
): DataTable[] {
  const block = registered(component);
  if (block === undefined) return [];
  const { type, read, options } = block;
  const source = sourceOf(read.source, options);
  if (source === undefined) return [];
  const { fetchUrl, method } = source;
  const shown = FormatOptionsSchema.parse(options);
  const period = periods.get(shown.periodScope ?? "");
  return arrangementsOf(read, component.children).map(
    ([suffix, arrangement]) => ({
      id: `${id}${suffix}`,
      location: fetchUrl,
      caption: shown.title ?? shown.label,
      searchable: false,
      columns: columnsOf(arrangement),
      source: {
        fetchUrl,
        search: false,
        sort: false,
        paginate: false,
        filter: false,
        periodScope: period && shown.periodScope,
      },
      block: {
        type: type.type,
        description: read.description ?? type.meta.description,
        arrangement,
        figures: figureFormatOf(shown),
        period,
        refusal: sourceRefusal(fetchUrl, method),
      },
    }),
  );
}

const PointSchema = z.looseObject({ x: z.unknown(), y: z.unknown() });
const SeriesSchema = z.looseObject({ data: z.array(z.unknown()) });

function pointRow(
  point: unknown,
  index: number,
  series: { series: string; isComparison: boolean },
): DataRow {
  const row = JsonObjectSchema.safeParse(point).data;
  if (row === undefined) {
    const y = z.number().nullable().safeParse(point).data;
    return { ...series, x: index, y: y ?? null };
  }
  return { ...row, ...series };
}

function seriesRows(entries: unknown, isComparison: boolean): DataRow[] {
  const list = z.array(z.unknown()).safeParse(entries).data ?? [];
  return list.flatMap((entry, index) => {
    const series = SeriesSchema.safeParse(entry).data;
    if (series === undefined) {
      return PointSchema.safeParse(entry).success
        ? [pointRow(entry, index, { series: "", isComparison })]
        : [];
    }
    const name = z.string().safeParse(series.name).data ?? "";
    return series.data.map((point, at) =>
      pointRow(point, at, { series: name, isComparison }),
    );
  });
}

/**
 * A block's answer as rows. An answer without the list its arrangement names
 * reads as no row, as the block draws it empty: a refusal would tell a strict
 * workspace's model something of the values.
 */
export function blockRows(
  answer: JsonObject,
  arrangement: BlockArrangement,
): DataRow[] {
  if (arrangement === "series") {
    return [
      ...seriesRows(answer.series, false),
      ...seriesRows(answer.comparisonSeries, true),
    ];
  }
  if (arrangement.list === undefined) return [answer];
  const entries = z
    .array(z.unknown())
    .safeParse(ownValue(answer, arrangement.list)).data;
  return (entries ?? []).flatMap((entry) => {
    const row = JsonObjectSchema.safeParse(entry).data;
    return row === undefined ? [] : [row];
  });
}
