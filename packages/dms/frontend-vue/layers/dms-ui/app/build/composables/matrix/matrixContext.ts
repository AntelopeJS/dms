import {
  inject,
  type ComputedRef,
  type InjectionKey,
  type VNodeChild,
} from "vue";
import type { Table } from "@tanstack/vue-table";
import type { FormField } from "../../../composables/form/types/field";
import type { TableViewColumn } from "../../../composables/table-view/types";
import type { BlockSaveMode } from "../../../types/block-save.generated";
import type { MatrixChange } from "../../../types/matrix.generated";
import type { Data } from "../../../types/table/base";
import type { CellEditorSpec } from "../cell-editing/cellEditor";
import type { MatrixFocusOrder } from "./matrixNavigation";
import type { RowValue } from "./matrixValues";
import type { MatrixFocus } from "./useMatrixFocus";
import type { MatrixSave } from "./useMatrixSave";

/** A column of a Matrix: a table view column, shut to edits when `editable` is `false`. */
export interface MatrixColumn extends TableViewColumn {
  editable?: boolean;
}

/** A column of a Matrix as its cells read it: the input its DataType draws and how a cell edits it. */
export interface MatrixColumnSpec {
  column: MatrixColumn;
  /** The column's header, translated. */
  header: string;
  field: FormField;
  /** How a cell of the column is edited; `undefined` when no cell edits that input. */
  editor: CellEditorSpec | undefined;
}

/** What the cells of a Matrix share. */
export interface MatrixContext {
  /** The block has a `saveUrl`: its cells may be edited. */
  canSave: ComputedRef<boolean>;
  mode: () => BlockSaveMode;
  specOf: (columnId: string) => MatrixColumnSpec | undefined;
  save: MatrixSave;
  focus: MatrixFocus;
  /** Names a row: its `labelKey` value, else its id. */
  rowLabel: (rowId: string, listed: Data) => string;
  /** Records the change of a cell, `rowLabel` naming its row in the toasts and the review. */
  record: (change: MatrixChange, rowLabel: string) => void;
  /** A value as the cell draws it, `row` being the row it sits on. */
  render: (columnId: string, value: RowValue, row: Data) => VNodeChild;
  /** A value as the user sees it, as text. */
  textOf: (columnId: string, value: RowValue) => string;
  /** The cells the focus moves through, in the order the table draws them. */
  focusOrderOf: (table: Table<Data>) => MatrixFocusOrder;
  /** Whether the cell takes the Tab key: the focused one, else the first while the focused one is not on screen. */
  isTabStop: (table: Table<Data>, rowId: string, columnId: string) => boolean;
  /** Whether the cell of `columnId` on the row as shown takes an edit. */
  isEditable: (columnId: string, shown: Data) => boolean;
}

export const MATRIX_CONTEXT: InjectionKey<MatrixContext> = Symbol("dms-matrix");

/** The context of the Matrix the calling cell sits in. */
export function useMatrixContext(): MatrixContext {
  const context = inject(MATRIX_CONTEXT);
  if (!context) throw new Error("A Matrix cell is drawn outside a Matrix");
  return context;
}
