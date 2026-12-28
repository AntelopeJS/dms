import type { Table } from "@tanstack/vue-table";
import type { Data, TableProps } from "./Table.types";
import type { theme } from "./tableComponentTheme";
import type { useTableComponentGroups } from "./tableComponentGroups";
import type { useTableComponentRows } from "./tableComponentRows";
import type { useTableComponentPinning } from "./tableComponentPinning";
import type { useReorderHandles } from "../../composables/table-view/useReorderHandles";

/**
 * What a row draws from beside its record. It leaves the table's loading
 * state out, which the table marks with `data-rows-loading` instead, so that
 * a list reading its rows again draws none of them.
 */
export type TableRowContext<T extends Data> = Pick<TableProps<T>, "reorder"> &
  Omit<ReturnType<typeof useTableComponentRows<T>>, "deletableRowId"> &
  Pick<
    ReturnType<typeof useTableComponentPinning<T>>,
    "getPinnedVariant" | "getPinnedLeftOffset" | "getPinnedRightOffset"
  > & {
    uiTable: ReturnType<typeof theme>;
    leadingCellCount: number;
    reorderHandles: ReturnType<typeof useReorderHandles>;
    hasPresenceRail: boolean;
    SELECTION_RAIL_BG: string;
    PRESENCE_RAIL_WIDTH_PX: string;
    syncClippedTitle: (event: MouseEvent) => void;
    expandedRowDomId: (rowId: string) => string;
  };

export type TableBodyContext<T extends Data> = Pick<
  TableProps<T>,
  "grouping" | "rowActions" | "loadError" | "emptyStates"
> & {
  t: ReturnType<typeof useI18n>["t"];
  uiTable: ReturnType<typeof theme>;
  table: Table<T>;
  row: TableRowContext<T>;
  bodyEntries: ReturnType<
    typeof useTableComponentGroups<T>
  >["bodyEntries"]["value"];
  collapsedGroups: string[];
  toggleGroup: (key: string) => void;
  isFirstPageLoading: boolean;
  skeletonRowCount: number;
  skeletonRowOpacity: (rowIndex: number) => number;
  skeletonWidth: (rowIndex: number, columnIndex: number) => string;
  isShowingArchived: boolean;
};
