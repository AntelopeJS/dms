import type { Column } from "@tanstack/vue-table";
import { isString } from "#dms-core/app/utils/type-check";
import type { ColumnDisplay } from "../data-types/useColumnValueRenderer";

declare module "@tanstack/vue-table" {
  /** The part of every column definition that takes no type parameter. */
  interface VisibilityColumnDef {
    type?: DataTypeConfig;
    cellWrap?: boolean;
    display?: ColumnDisplay;
  }
}

/** What the table keeps in a column's `meta`, beside what Nuxt UI declares there. */
export interface TableColumnMeta {
  label?: string;
  align?: "right";
}

/** The label the table keeps for `column`, once it replaced its header by a renderer. */
export function columnLabel<T>(column: Column<T>): string | undefined {
  const { meta } = column.columnDef;
  return meta && "label" in meta && isString(meta.label)
    ? meta.label
    : undefined;
}

/** Whether the cells and the header of `column` are aligned to the right. */
export function isRightAligned<T>(column: Column<T>): boolean {
  const { meta } = column.columnDef;
  return meta !== undefined && "align" in meta && meta.align === "right";
}
