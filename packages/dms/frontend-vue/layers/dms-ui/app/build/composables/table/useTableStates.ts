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

interface TableStates {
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
  const updateStateValue = <V>(
    updaterOrValue: Updater<V>,
    stateRef: Ref<V>,
  ) => {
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
    onColumnVisibilityChange: (updater: Updater<VisibilityState>) =>
      updateStateValue(updater, states.columnVisibilityState),
    onColumnPinningChange: (updater: Updater<ColumnPinningState>) =>
      updateStateValue(updater, states.columnPinningState),
    onColumnSizingChange: (updater: Updater<ColumnSizingState>) =>
      updateStateValue(updater, states.columnSizingState),
    onGlobalFilterChange: (updater: Updater<string>) =>
      updateStateValue(updater, states.globalFilterState),
    onColumnOrderChange: (updater: Updater<string[]>) =>
      updateStateValue(updater, states.columnOrderState),
    onRowSelectionChange: (updater: Updater<RowSelectionState>) =>
      updateStateValue(updater, states.rowSelectionState),
    onSortingChange: (updater: Updater<SortingState>) =>
      updateStateValue(updater, states.sortingState),
    onExpandedChange: (updater: Updater<ExpandedState>) =>
      updateStateValue(updater, states.expandedState),
    onPaginationChange: (updater: Updater<PaginationState>) =>
      updateStateValue(updater, states.paginationState),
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
    updateStateValue,
    deleteFilter,
    deleteSorting,
    stateHandlers,
    stateGetters,
  };
};
