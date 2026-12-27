import type { RequestContext } from "@antelopejs/interface-api";
import type { DataControllerInstance } from "@antelopejs/interface-data-api";
import type { FieldValues } from "@antelopejs/interface-data-api/metadata";
import type {
  TableViewImportRefusal,
  TableViewMoveResult,
} from "../data-functions";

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

/**
 * The move of a row in a list ordered by hand.
 *
 * @internal
 */
export interface RowMove {
  id: string;
  /** The number column holding the rows' positions. */
  field: string;
  /** The row it goes right after, while the list holds it. */
  after: string | undefined;
  /** The row it goes right before, when the list does not hold `after`. */
  before: string | undefined;
  /** Saves the position of one row. */
  write: (position: TableViewMoveResult["positions"][number]) => Promise<void>;
}
