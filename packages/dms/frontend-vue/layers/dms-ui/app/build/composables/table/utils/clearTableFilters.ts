import type { Ref } from "vue";
import type { PaginationState } from "@tanstack/vue-table";
import type { TableFilter } from "../../../components/table/TableRoot.vue";
import { isFilterEffective } from "../../table-view/utils/tableQuery";

export interface TableNarrowingState {
  columnFilters: Ref<TableFilter[]>;
  /** The toolbar search text. */
  globalFilter: Ref<string | undefined>;
  /** Sent back to the first page after a clear. */
  pagination?: Ref<PaginationState>;
  /**
   * The active display applies the search (true by default); an ignored
   * search neither narrows the rows nor needs offering to clear.
   */
  searchApplies?: Ref<boolean>;
  /**
   * Filters the table applies without showing them (the page URL's
   * `queryParamFilters`) narrow the rows: they count as filters, though no
   * clear action reaches them.
   */
  hiddenFiltersApply?: Ref<boolean>;
}

/** What a clear would change. */
export interface ClearableTableFilters {
  /** Filter chips, those of the quick filters included. */
  filters: boolean;
  search: boolean;
}

const sameValue = (a: TableFilter["value"], b: TableFilter["value"]): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const initialModeOf = (filter: TableFilter): string =>
  filter.initialMode ?? filter.mode;

/**
 * The filter chips once cleared: a pinned (default) filter goes back to its
 * initial value and compare mode, any other chip is dropped.
 */
export const resetColumnFilters = (filters: TableFilter[]): TableFilter[] =>
  filters
    .filter((filter) => filter.pinned)
    .map((filter) => ({
      ...filter,
      mode: initialModeOf(filter),
      value: filter.initialValue,
    }));

const hasClearableColumnFilters = (filters: TableFilter[]): boolean =>
  filters.some((filter) =>
    filter.pinned
      ? filter.mode !== initialModeOf(filter) ||
        !sameValue(filter.value, filter.initialValue)
      : true,
  );

const hasSearch = (state: TableNarrowingState): boolean =>
  !!state.globalFilter.value && (state.searchApplies?.value ?? true);

export const clearableTableFilters = (
  state: TableNarrowingState,
): ClearableTableFilters => ({
  filters: hasClearableColumnFilters(state.columnFilters.value),
  search: hasSearch(state),
});

/** The rows are narrowed by a search, a filter chip or a hidden filter. */
export const isTableNarrowed = (state: TableNarrowingState): boolean =>
  hasSearch(state) ||
  state.columnFilters.value.some(isFilterEffective) ||
  !!state.hiddenFiltersApply?.value;

/** i18n key of a clear action, naming what it clears. */
export const clearTableFiltersLabelKey = (
  clearable: ClearableTableFilters,
): string =>
  clearable.filters && clearable.search
    ? "dms.table.clear_filters_and_search"
    : clearable.search
      ? "dms.table.clear_search"
      : "dms.table.clear_filters";

const backToFirstPage = (state: TableNarrowingState): void => {
  if (state.pagination && state.pagination.value.pageIndex !== 0) {
    state.pagination.value = { ...state.pagination.value, pageIndex: 0 };
  }
};

/** Empties the toolbar search alone, back to the first page. */
export const clearTableSearch = (state: TableNarrowingState): void => {
  state.globalFilter.value = "";
  backToFirstPage(state);
};

/** Clears the filter chips alone (pinned ones reset), back to the first page. */
export const clearTableColumnFilters = (state: TableNarrowingState): void => {
  state.columnFilters.value = resetColumnFilters(state.columnFilters.value);
  backToFirstPage(state);
};

export const clearTableFilters = (state: TableNarrowingState): void => {
  state.columnFilters.value = resetColumnFilters(state.columnFilters.value);
  clearTableSearch(state);
};
