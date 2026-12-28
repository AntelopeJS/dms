import { mergeColumnOrder } from "./utils/columnOrder";
import type { ModelRef, Ref } from "vue";
import type {
  Data,
  TableEmits,
  TableFilter,
  TableProps,
} from "../../components/table/TableRoot.vue";
import {
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useVueTable,
  type ColumnPinningState,
  type ColumnSizingState,
  type ExpandedState,
  type PaginationState,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/vue-table";
import { rowKeyOf } from "./utils/rowId";
import {
  useTableColumns,
  type LabeledColumn,
  type TableStyleSlots,
} from "./useTableColumns";
import { useTableStates } from "./useTableStates";
import { columnLabel } from "./types";
import {
  ALWAYS_PINNED_LEFT_COLUMN_IDS,
  ALWAYS_PINNED_RIGHT_COLUMN_IDS,
} from "./constants";

const DEFAULT_ROW_ID_KEY = "_id";

const filterAvailableIds = (ids: string[], columns: { id?: string }[]) =>
  ids.filter((id) => columns.some((col) => col.id === id));

const buildPinnedSide = (forcedIds: string[], existing: string[]) =>
  forcedIds.length === 0
    ? existing
    : [...forcedIds, ...existing.filter((id) => !forcedIds.includes(id))];

const applyAlwaysPinned = (
  pinningState: ModelRef<ColumnPinningState>,
  columns: { id?: string }[],
) => {
  const leftIds = filterAvailableIds(ALWAYS_PINNED_LEFT_COLUMN_IDS, columns);
  const rightIds = filterAvailableIds(ALWAYS_PINNED_RIGHT_COLUMN_IDS, columns);
  if (leftIds.length === 0 && rightIds.length === 0) return;

  pinningState.value = {
    left: buildPinnedSide(leftIds, pinningState.value.left ?? []),
    right: buildPinnedSide(rightIds, pinningState.value.right ?? []),
  };
};

interface UseTableProps<T> {
  tableProps: TableProps<T>;
  emits: TableEmits<T>;
  states: {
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
  };
  ui: ComputedRef<TableStyleSlots>;
  /** Adds the expander column (the table renders an `expanded` slot). */
  expandable?: boolean;
  /** DOM id of a row's detail band, for the caret's aria-controls. */
  expandedRowDomId?: (rowId: string) => string;
  /** True while the table lists archived rows (archive mode toggle on). */
  showArchived?: Ref<boolean>;
  /** Column header menus and resizing. Defaults to true. */
  columnMenus?: boolean;
}

/**
 * The records of a new list, each one equal to a record already drawn given
 * back as that same object: a list that reads its rows again then draws only
 * the ones that changed.
 */
function keepDrawnRecords<T extends Data>(
  records: T[],
  drawn: readonly T[] | undefined,
): T[] {
  if (!drawn?.length || records === drawn) return records;
  const byContent = new Map(
    drawn.map((record) => [JSON.stringify(record), record]),
  );
  return records.map(
    (record) => byContent.get(JSON.stringify(record)) ?? record,
  );
}

export const useTable = <T extends Data>(props: UseTableProps<T>) => {
  const { emits, states } = props;
  const { rowActions } = props.tableProps;
  const rowIdKey = props.tableProps.rowIdKey ?? DEFAULT_ROW_ID_KEY;

  const tableData = computed<T[]>((drawn) =>
    keepDrawnRecords(props.tableProps.data ?? [], drawn),
  );

  const { columns } = useTableColumns<T>({
    data: tableData,
    get columns() {
      return props.tableProps.columns;
    },
    rowIdKey,
    rowActions,
    canExport: props.tableProps.canExport,
    emits,
    ui: props.ui,
    componentId: props.tableProps.componentId,
    formContainer: props.tableProps.formContainer,
    formPages: props.tableProps.formPages,
    routeParams: props.tableProps.routeParams,
    onCustomRowAction: props.tableProps.onCustomRowAction,
    expandable: props.expandable,
    expandedRowDomId: props.expandedRowDomId,
    showArchived: props.showArchived,
    columnMenus: props.columnMenus,
    defaultSort: props.tableProps.defaultSort,
    labelKey: props.tableProps.labelKey,
  });

  const declaredColumnOrder = columns.value
    .map((x) => x.id ?? "")
    .filter(Boolean);
  states.columnOrderState.value = mergeColumnOrder(
    states.columnOrderState.value,
    declaredColumnOrder,
  );

  watchEffect(() =>
    applyAlwaysPinned(states.columnPinningState, columns.value),
  );

  const { deleteFilter, deleteSorting, stateHandlers, stateGetters } =
    useTableStates(states);

  const isManualFiltering =
    props.tableProps.columnFiltersOptions?.manualFiltering;
  const isManualSorting = props.tableProps.sortingOptions?.manualSorting;

  const tableConfig = shallowRef({
    data: tableData,

    get columns() {
      return columns.value;
    },

    ...stateHandlers,

    ...props.tableProps.globalFilterOptions,
    ...props.tableProps.orderOptions,
    ...props.tableProps.columnFiltersOptions,
    getFilteredRowModel: isManualFiltering ? undefined : getFilteredRowModel(),

    ...props.tableProps.rowSelectionOptions,

    ...props.tableProps.sortingOptions,
    getSortedRowModel: isManualSorting ? undefined : getSortedRowModel(),

    ...props.tableProps.expandedOptions,
    getExpandedRowModel: getExpandedRowModel(),

    ...props.tableProps.paginationOptions,
    getPaginationRowModel: getPaginationRowModel(),

    columnResizeMode: "onChange" as const,

    enableColumnResizing: props.columnMenus !== false,
    ...props.tableProps.sizingOptions,

    state: stateGetters,

    getRowId: (row: T, index: number, parent?: { id: string }) =>
      rowKeyOf(row, rowIdKey) ??
      (parent ? [parent.id, index].join(".") : String(index)),

    getCoreRowModel: getCoreRowModel(),
  });

  const table = useVueTable(tableConfig.value);

  watch(
    () => props.tableProps.paginationOptions?.rowCount,
    (newRowCount) => {
      table.setOptions((prev) => ({
        ...prev,
        rowCount: newRowCount,
      }));
    },
  );

  watch(
    () => props.tableProps.sortingOptions?.enableSorting,
    (enableSorting) => {
      table.setOptions((prev) => ({ ...prev, enableSorting }));
    },
  );

  const labeledColumns: ComputedRef<LabeledColumn<T>[]> = computed(() => {
    return table
      .getAllColumns()
      .map((col) => ({
        label: columnLabel(col),
        column: col,
      }))
      .filter((col): col is LabeledColumn<T> => !!col.label);
  });

  return {
    table,
    data: tableData,
    columns,
    declaredColumnOrder,
    labeledColumns,
    deleteFilter,
    deleteSorting,
  };
};
