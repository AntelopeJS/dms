import type { PaginationState, SortingState } from "@tanstack/vue-table";
import { isObject } from "#dms-core/app/utils/type-check";
import type { TableFilter } from "../../../components/table/TableRoot.vue";

interface QueryConfig {
  pagination: PaginationState;
  sorting: SortingState;
  columnFilters: TableFilter[];
  hiddenFilters?: TableFilter[];
  globalFilter?: string;
  /** The values of the sorted field, in the order their groups are listed. */
  groupOrder?: unknown[];
}

interface TableDataKeyConfig {
  /** Undefined on a table view rendered outside a registered page component. */
  componentId: string | undefined;
  pageId: string | undefined;
  /** Serialized as-is; the key only has to change when the request changes. */
  query: unknown;
  archiveQuery: unknown;
  isSelfManaged: boolean;
  /** The resolved URL of a `TableView.fromSource` table. */
  sourceUrl?: string;
}

const NO_VALUE_COMPARE_MODES = new Set(["is_empty", "is_not_empty"]);

/** A range as the pair the list route reads (`start,end`), any other value as it is. */
const sentValue = ({ value }: TableFilter): TableFilter["value"] =>
  isObject(value) && value !== null && "start" in value && "end" in value
    ? [value.start, value.end]
    : value;

export const isFilterEffective = (filter: TableFilter): boolean => {
  if (NO_VALUE_COMPARE_MODES.has(filter.mode)) return true;
  const value = sentValue(filter);
  if (value === undefined || value === null) return false;
  if (value === "") return false;
  if (Array.isArray(value)) {
    if (value.length === 0) return false;
    if (value.some((v) => v === undefined || v === null || v === "")) {
      return false;
    }
  }
  return true;
};

type FiltersQuery = Record<string, string | string[]>;

/** The conditions of one column, each once: a single one is a plain value. */
const joinConditions = (
  ...conditions: (string | string[] | undefined)[]
): string | string[] => {
  const distinct = [...new Set(conditions.flatMap((value) => value ?? []))];
  const [first, ...others] = distinct;
  return first !== undefined && others.length === 0 ? first : distinct;
};

/**
 * The filters as the list route reads them. Several on one column are all
 * sent, for a row to pass each (see {@link combineFilters}).
 */
export const buildFiltersQuery = (filters: TableFilter[]): FiltersQuery =>
  filters.filter(isFilterEffective).reduce<FiltersQuery>((acc, val) => {
    const key = `filter_${val.accessorKey}`;
    acc[key] = joinConditions(
      acc[key],
      `${val.mode}:${String(sentValue(val))}`,
    );
    return acc;
  }, {});

/**
 * The column filters (the filters row, a saved view) laid over the hidden
 * ones (a tab, a route or query parameter). On a column both filter, both
 * are sent: the list route keeps the rows passing every filter of a column
 * (AND), so a tab never lists rows it excludes, and two filters no row can
 * pass list nothing.
 */
export const combineFilters = (hidden: FiltersQuery, column: FiltersQuery) => {
  const layered = Object.entries(column).map(
    ([key, value]): [string, string | string[]] => [
      key,
      joinConditions(
        Object.hasOwn(hidden, key) ? hidden[key] : undefined,
        value,
      ),
    ],
  );
  return { ...hidden, ...Object.fromEntries(layered) };
};

export const buildTableQuery = (config: QueryConfig): TableQueryParams => {
  const pageSize = config.pagination.pageSize;
  const activeSort = config.sorting[0];

  const filters = combineFilters(
    buildFiltersQuery(config.hiddenFilters || []),
    buildFiltersQuery(config.columnFilters),
  );

  return {
    ...filters,
    search: config.globalFilter ?? undefined,
    offset: config.pagination.pageIndex * pageSize,
    limit: pageSize,
    sortKey: activeSort?.id ? activeSort.id : undefined,
    sortDirection: activeSort?.id
      ? activeSort.desc
        ? SortDirection.desc
        : SortDirection.asc
      : undefined,
    ...(config.groupOrder && {
      groupOrder: JSON.stringify(config.groupOrder),
    }),
  };
};

export const buildTableDataKey = (config: TableDataKeyConfig): string =>
  `table-view-${config.componentId}-${config.pageId}-${JSON.stringify({
    query: config.query,
    archiveQuery: config.archiveQuery,
    isSelfManaged: config.isSelfManaged,
    sourceUrl: config.sourceUrl,
  })}`;
