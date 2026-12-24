import type { RequestContext } from "@antelopejs/interface-api";
import type { DataControllerInstance } from "@antelopejs/interface-data-api";
import type { Parameters } from "@antelopejs/interface-data-api/components";
import type { FieldValues } from "@antelopejs/interface-data-api/metadata";
import type { User } from "../../../auth/db";
import type { TableViewImportRefusal } from "../data-functions";
import type { TableViewFooterSummary } from "../options";

/**
 * One data row of an import file, as the body a `new` request would carry.
 *
 * @internal
 */
export interface TableViewImportRow {
  /** The spreadsheet line the row starts on: 1 is the header, 2 the first data row. */
  line: number;
  body: FieldValues;
}

/**
 * What reading an import file answers: the rows it holds, with a cell the
 * reader refused left out of its row, and the refusals of those cells and of
 * the file as a whole (a file refused as a whole holds no row).
 *
 * @internal
 */
export interface TableViewImportRead {
  rows: TableViewImportRow[];
  refusals: TableViewImportRefusal[];
}

/**
 * The figures of a footer, by summary id.
 *
 * @internal
 */
export type FooterSummaryValues = Record<string, number>;

/**
 * The footer summaries to compute, by summary id, and the list request whose
 * rows they cover.
 *
 * @internal
 */
export interface TableViewSummaryRequest {
  controller: DataControllerInstance;
  ctx: RequestContext;
  listParams: Parameters.ListParameters;
  summaries: Record<string, TableViewFooterSummary>;
  user?: User;
  permissions?: Set<string>;
}

/**
 * The table export to start: the list request whose rows it holds, narrowed
 * to `ids` when the selection sent some.
 *
 * @internal
 */
export interface TableViewExportRequest {
  controller: DataControllerInstance;
  ctx: RequestContext;
  listParams: Parameters.ListParameters;
  format?: string;
  delivery?: string;
  ids?: string[];
  user?: User;
}

/**
 * The most distinct values of one column a table view draws as badges; a
 * column holding more shows its values plain.
 *
 * @internal
 */
export const MAX_COLUMN_VALUES = 25;

/**
 * The distinct values one column holds over the rows a caller may list.
 *
 * @internal
 */
export interface ColumnValues {
  column: string;
  /** Its text values, in no order; values of any other type are left out. */
  values: string[];
  /** Whether the column holds at most {@link MAX_COLUMN_VALUES} distinct values. */
  complete: boolean;
}

/** @internal */
export type RowBulkOperationParams = [
  thisObj: DataControllerInstance,
  ctx: RequestContext,
  ids: string | string[],
];
