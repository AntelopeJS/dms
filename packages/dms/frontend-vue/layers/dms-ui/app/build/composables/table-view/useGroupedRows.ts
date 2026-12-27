import { EYEBROW_CLASS } from "../../utils/eyebrow";
import { get } from "@nuxt/ui/runtime/utils/index.js";
import { h, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue";
import type {
  TableViewColumn,
  TableViewGroupedConfig,
} from "../../../composables/table-view/types";
import type {
  Data,
  TableFilter,
  TableRowGrouping,
} from "../../components/table/TableRoot.vue";
import { useColumnValueRenderer } from "../data-types/useColumnValueRenderer";
import { detach } from "../detach";
import type { TableCountQuery } from "./useTableRows";
import type { RowActionRule } from "#dms-core/app/types/row-action";
import {
  dateGroupLabel,
  groupedRowKey,
  groupFilter,
  NO_GROUP_KEY,
  PINNED_GROUP_KEY,
} from "./utils/groupedRows";

const GROUP_EYEBROW_CLASS = `${EYEBROW_CLASS} text-dimmed`;

export interface GroupedRowsOptions {
  /** Follows the group-by the user picks in the options menu. */
  grouped: MaybeRefOrGetter<TableViewGroupedConfig | undefined>;
  /** The grouped display is the one shown. */
  isActive: ComputedRef<boolean>;
  columns: TableViewColumn[];
  /** The rows listed. */
  rows: ComputedRef<Data[] | undefined>;
  /** The count query of the rows listed, narrowed by one more filter. */
  countQuery: (filter: TableFilter) => TableCountQuery["query"];
  /** Asks the counts, by id, in one request (`count/batch`). */
  countBatch: (queries: TableCountQuery[]) => Promise<Record<string, number>>;
  /** The table's `pinnedRows`, its rows grouped first with `grouped.pinned`. */
  pinnedRows?: RowActionRule;
}

/**
 * The `grouped` display: the grid's rows sorted on the grouped column, a
 * header row before each group — the value as its cell draws it, or the day
 * or week of a date — and, with `count`, how many rows each group holds.
 * With `pinned`, the rows `pinnedRows` accepts lead in a group of their own,
 * counted over the rows listed, as they are pinned within the page.
 */
export function useGroupedRows(options: GroupedRowsOptions) {
  const { isActive, columns, rows } = options;
  const { t, locale } = useI18n();
  const { renderColumnValue } = useColumnValueRenderer();
  const { processI18n } = useTranslation();
  const errorPresenter = useApiErrorPresenter();
  const grouped = computed(() => toValue(options.grouped));
  const by = computed(() => grouped.value?.by ?? "value");
  const field = computed(() => grouped.value?.groupByField ?? "");
  const column = computed(() =>
    columns.find((candidate) => candidate.accessorKey === field.value),
  );

  const pinnedRule = computed(() =>
    grouped.value?.pinned ? options.pinnedRows : undefined,
  );
  const keyOf = (row: Data): string =>
    grouped.value
      ? groupedRowKey(row, grouped.value, locale.value, pinnedRule.value)
      : NO_GROUP_KEY;

  const eyebrow = (text: string) =>
    h("span", { class: GROUP_EYEBROW_CLASS }, text);
  const header = (key: string, row: Data) => {
    if (key === PINNED_GROUP_KEY) {
      const label = grouped.value?.pinnedLabel;
      return eyebrow(
        label ? processI18n(label) : t("dms.table.grouped.pinned"),
      );
    }
    if (key === NO_GROUP_KEY) return eyebrow(t("dms.table.grouped.none"));
    if (by.value !== "value") {
      return eyebrow(
        dateGroupLabel(key, by.value, locale.value, {
          today: t("dms.table.grouped.today"),
          yesterday: t("dms.table.grouped.yesterday"),
          weekOf: (date) => t("dms.table.grouped.week_of", { date }),
        }),
      );
    }
    if (!column.value) return key;
    const value: unknown = get(row, field.value);
    return renderColumnValue(column.value, { [field.value]: value });
  };

  const counts = ref<Record<string, number>>({});
  const listedKeys = computed(() =>
    isActive.value && grouped.value?.count
      ? [...new Set((rows.value ?? []).map(keyOf))].filter(
          (key) => key !== PINNED_GROUP_KEY,
        )
      : [],
  );
  const pinnedCount = computed(
    () =>
      (rows.value ?? []).filter((row) => keyOf(row) === PINNED_GROUP_KEY)
        .length,
  );

  const countQueries = computed(() =>
    listedKeys.value.flatMap((key) => {
      const filter = groupFilter(field.value, key, by.value);
      return filter ? [{ id: key, query: options.countQuery(filter) }] : [];
    }),
  );

  let countReads = 0;
  const refreshCounts = async () => {
    const queries = countQueries.value;
    if (import.meta.env.SSR || queries.length === 0) return;
    countReads += 1;
    const read = countReads;
    try {
      const answer = await options.countBatch(queries);
      if (read === countReads) counts.value = answer;
    } catch (error: unknown) {
      if (read !== countReads) return;
      errorPresenter.presentError(error, {
        fallbackKey: "dms.table.load_error_title",
      });
    }
  };

  if (grouped.value?.count) {
    watch(countQueries, () => detach(refreshCounts()), {
      immediate: true,
      deep: true,
    });
  }

  const grouping = computed<TableRowGrouping<Data> | undefined>(() => {
    const config = grouped.value;
    if (!isActive.value || !config) return undefined;
    return {
      keyOf,
      header,
      collapsible: config.collapsible,
      countOf: config.count
        ? (key) =>
            key === PINNED_GROUP_KEY ? pinnedCount.value : counts.value[key]
        : undefined,
    };
  });

  return { grouping, refreshCounts };
}
