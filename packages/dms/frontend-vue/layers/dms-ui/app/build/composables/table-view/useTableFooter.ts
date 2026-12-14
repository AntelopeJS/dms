import { ownValue } from "#dms-core/app/utils/own-value";
import { readableNumberFormat } from "#dms-core/app/utils/formatter";
import type { ComputedRef } from "vue";
import type {
  TableViewColumn,
  TableViewFooter,
  TableViewFooterSummaryConfig,
} from "../../../composables/table-view/types";
import type {
  TableFooterLegendItem,
  TableFooterTexts,
} from "../../components/table/TableRoot.vue";
import {
  inColumnMainUnit,
  useColumnValueRenderer,
} from "../data-types/useColumnValueRenderer";
import type { TableCountQuery } from "./useTableRows";

export interface TableFooterOptions {
  footer: TableViewFooter | undefined;
  columns: TableViewColumn[];
  location: string;
  /** The list query without paging: the rows the figures cover. */
  query: ComputedRef<TableCountQuery["query"]>;
  /** Prefix of the data key, unique to the table on its page. */
  dataKey: string;
}

interface LegendItemOption {
  label?: string;
  textColor?: string;
  iconColor?: string;
}

const UNSORTED_KEYS = new Set(["sortKey", "sortDirection", "groupOrder"]);

/**
 * The footer band of a table view: its texts, the figures the `summary`
 * route computes over every listed row — a sum read like its column's cells
 * unless a `format` is given — and the legend of a select column.
 */
export function useTableFooter(options: TableFooterOptions) {
  const { footer, columns, location } = options;
  const summaries = footer?.summary ?? [];
  const { locale } = useI18n();
  const { processI18n } = useTranslation();
  const { renderValue } = useColumnValueRenderer();

  const summaryQuery = computed(() => ({
    ...Object.fromEntries(
      Object.entries(options.query.value).filter(
        ([key]) => !UNSORTED_KEYS.has(key),
      ),
    ),
    ids: summaries.map((summary) => summary.id),
  }));

  const summaryData = useApiData<Record<string, number>>(
    `${options.dataKey}-summary`,
    ({ $authFetch, signal }) =>
      summaries.length === 0
        ? Promise.resolve({})
        : $authFetch<Record<string, number>>(`${location}/summary`, {
            query: summaryQuery.value,
            signal,
          }),

    { lazy: true, watch: [summaryQuery], refreshOnPageRefresh: false },
  );
  const { data: values } = summaryData;

  const formatSummary = (
    summary: TableViewFooterSummaryConfig,
    value: number | undefined,
  ) => {
    if (value === undefined) return undefined;
    const column =
      summary.op === "sum"
        ? columns.find((candidate) => candidate.accessorKey === summary.field)
        : undefined;
    if (summary.format) {
      return readableNumberFormat(locale.value, summary.format).format(
        column ? inColumnMainUnit(column, value) : value,
      );
    }
    return column
      ? renderValue(column, value, undefined)
      : readableNumberFormat(locale.value).format(value);
  };

  const legendColumn = columns.find(
    (column) => column.accessorKey === footer?.legend,
  );
  const legend = computed<TableFooterLegendItem[] | undefined>(() => {
    const options: { items?: LegendItemOption[] } | undefined =
      legendColumn?.type?.inputComponent?.options;
    const items = options?.items;
    return items?.map((item) => ({
      label: processI18n(item.label ?? ""),
      color: item.textColor ?? item.iconColor,
    }));
  });

  const resolved = computed<TableFooterTexts | undefined>(() =>
    footer
      ? {
          countLabel: footer.countLabel,
          hint: footer.hint,
          summaries: summaries.map((summary) => ({
            id: summary.id,
            label: processI18n(summary.label),
            value: formatSummary(
              summary,
              values.value ? ownValue(values.value, summary.id) : undefined,
            ),
          })),
          legend: legend.value,
        }
      : undefined,
  );

  return {
    footer: resolved,
    refreshSummaries: () =>
      summaries.length > 0 ? summaryData.refresh() : undefined,
  };
}
