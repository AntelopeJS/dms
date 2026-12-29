import { functionalUpdate } from "@tanstack/vue-table";
import type { ModelRef } from "vue";
import type {
  ColumnPinningState,
  ColumnSizingState,
  ExpandedState,
  GroupingState,
  PaginationState,
  RowSelectionState,
  SortingState,
  Updater,
  VisibilityState,
} from "@tanstack/vue-table";
import type { TableFilter } from "../../components/table/TableRoot.vue";

export interface TableStates {
  globalFilterState: ModelRef<string>;
  columnFiltersState: ModelRef<TableFilter[]>;
  columnOrderState: ModelRef<string[]>;
  columnVisibilityState: ModelRef<VisibilityState>;
  columnPinningState: ModelRef<ColumnPinningState>;
  columnSizingState: ModelRef<ColumnSizingState>;
  rowSelectionState: ModelRef<RowSelectionState>;
  sortingState: ModelRef<SortingState>;
  expandedState: ModelRef<ExpandedState>;
  paginationState: ModelRef<PaginationState>;
}

/**
 * TanStack's own grouping, which the table does not use. A cell reads it, and
 * left unset it comes from the state TanStack replaces with each new data, so
 * every row would draw again.
 */
const NO_GROUPING: GroupingState = [];

export const useTableStates = (states: TableStates) => {
  const stateHandler =
    <V>(stateRef: Ref<V>) =>
    (updaterOrValue: Updater<V>) => {
      stateRef.value = functionalUpdate(updaterOrValue, stateRef.value);
    };

  const deleteFilter = (index: number) => {
    const filter = states.columnFiltersState.value[index];
    if (!filter || filter.pinned) return;
    states.columnFiltersState.value = states.columnFiltersState.value.filter(
      (_, i) => i !== index,
    );
  };

  const deleteSorting = (index: number) => {
    states.sortingState.value = states.sortingState.value.filter(
      (_, i) => i !== index,
    );
  };

  const stateHandlers = {
    onColumnVisibilityChange: stateHandler(states.columnVisibilityState),
    onColumnPinningChange: stateHandler(states.columnPinningState),
    onColumnSizingChange: stateHandler(states.columnSizingState),
    onGlobalFilterChange: stateHandler(states.globalFilterState),
    onColumnOrderChange: stateHandler(states.columnOrderState),
    onRowSelectionChange: stateHandler(states.rowSelectionState),
    onSortingChange: stateHandler(states.sortingState),
    onExpandedChange: stateHandler(states.expandedState),
    onPaginationChange: stateHandler(states.paginationState),
  };

  const stateGetters = {
    grouping: NO_GROUPING,
    get globalFilter() {
      return states.globalFilterState.value;
    },
    get columnOrder() {
      return states.columnOrderState.value;
    },
    get columnVisibility() {
      return states.columnVisibilityState.value;
    },
    get columnPinning() {
      return states.columnPinningState.value;
    },
    get columnSizing() {
      return states.columnSizingState.value;
    },
    get rowSelection() {
      return states.rowSelectionState.value;
    },
    get sorting() {
      return states.sortingState.value;
    },
    get expanded() {
      return states.expandedState.value;
    },
    get pagination() {
      return states.paginationState.value;
    },
  };

  return {
    deleteFilter,
    deleteSorting,
    stateHandlers,
    stateGetters,
  };
};
