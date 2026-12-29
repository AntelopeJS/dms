import { computed, provide } from "vue";
import type { Table } from "@tanstack/vue-table";
import { ownValue } from "#dms-core/app/utils/own-value";
import { isNumber, isString } from "#dms-core/app/utils/type-check";
import type { FormField } from "../../../composables/form/types/field";
import type { Data } from "../../../types/table/base";
import type {
  BlockConflictMode,
  BlockSaveMode,
} from "../../../types/block-save.generated";
import { detach } from "../detach";
import { resolveCellEditor } from "../cell-editing/cellEditor";
import { useColumnValueRenderer } from "../data-types/useColumnValueRenderer";
import {
  MATRIX_CONTEXT,
  type MatrixColumn,
  type MatrixColumnSpec,
  type MatrixContext,
} from "./matrixContext";
import { cellStateOf, textOfChild, type RowValue } from "./matrixValues";
import { useMatrixFocus } from "./useMatrixFocus";
import { useMatrixSave } from "./useMatrixSave";

const DEFAULT_ROW_ID_KEY = "_id";

/** The columns on screen from left to right: a pinned one leaves its place in the column order. */
const drawnColumns = (table: Table<Data>) => [
  ...table.getLeftVisibleLeafColumns(),
  ...table.getCenterVisibleLeafColumns(),
  ...table.getRightVisibleLeafColumns(),
];

/** What a Matrix reads from its options, as getters so each one follows the block's props. */
export interface UseMatrixOptions {
  columns: () => MatrixColumn[];
  rowIdKey: () => string | undefined;
  labelKey: () => string | undefined;
  saveUrl: () => string | undefined;
  saveMode: () => BlockSaveMode | undefined;
  conflicts: () => BlockConflictMode | undefined;
  review: () => boolean | undefined;
  undoSeconds: () => number | undefined;
}

/**
 * The state the cells of a Matrix share, provided to them: the input of each
 * column, the save, the keyboard focus, and how a value reads as text.
 */
export function useMatrix(options: UseMatrixOptions): MatrixContext {
  const { t } = useI18n();
  const { processI18n } = useTranslation();
  const { resolveError } = useApiErrorPresenter();
  const { renderValue } = useColumnValueRenderer();
  const rowLabels = new Map<string, string>();

  const specs = computed(
    () =>
      new Map<string, MatrixColumnSpec>(
        options.columns().map((column) => {
          const header = processI18n(column.header);
          const field: FormField = {
            id: column.id,
            label: header,
            component: column.type.inputComponent,
            type: column.type.id,
          };
          return [
            column.id,
            { column, header, field, editor: resolveCellEditor(field) },
          ];
        }),
      ),
  );
  const mode = () => options.saveMode() ?? "immediate";
  const canSave = computed(() => !!options.saveUrl());

  function textOf(columnId: string, value: RowValue): string {
    const column = specs.value.get(columnId)?.column;
    if (!column) return String(value ?? "");
    const text = textOfChild(renderValue(column, value, undefined, "full"));
    return text || String(value ?? "");
  }

  const save = useMatrixSave({
    saveUrl: options.saveUrl,
    rowIdKey: () => options.rowIdKey() ?? DEFAULT_ROW_ID_KEY,
    mode,
    conflicts: options.conflicts,
    review: () => options.review() ?? false,
    undoSeconds: options.undoSeconds,
    failureText: (error) =>
      resolveError(error, { fallbackKey: "dms.matrix.save_failed" })?.message ??
      t("dms.matrix.save_failed"),
    line: (change) => ({
      title: rowLabels.get(change.rowId) ?? change.rowId,
      detail: specs.value.get(change.columnId)?.header,
      before: textOf(change.columnId, change.previous),
      after: textOf(change.columnId, change.value),
    }),
  });

  const focus = useMatrixFocus();
  const context: MatrixContext = {
    canSave,
    mode,
    specOf: (columnId) => specs.value.get(columnId),
    save,
    focus,
    rowLabel(rowId, listed) {
      const key = options.labelKey();
      const named = key === undefined ? undefined : ownValue(listed, key);
      return isString(named) || isNumber(named) ? String(named) : rowId;
    },
    record(change, rowLabel) {
      rowLabels.set(change.rowId, rowLabel);
      detach(save.core.record(change));
    },
    render(columnId, value, row) {
      const column = specs.value.get(columnId)?.column;
      return column ? renderValue(column, value, row, "cell") : String(value);
    },
    textOf,
    isTabStop(table, rowId, columnId) {
      const { active } = focus;
      const isShown =
        active.value !== null &&
        Object.hasOwn(table.getRowModel().rowsById, active.value.rowId) &&
        specs.value.has(active.value.columnId) &&
        table.getColumn(active.value.columnId)?.getIsVisible() === true;
      if (isShown) return focus.isActive(rowId, columnId);
      const first = drawnColumns(table).find((column) =>
        specs.value.has(column.id),
      );
      return (
        table.getRowModel().rows[0]?.id === rowId && first?.id === columnId
      );
    },
    focusOrderOf: (table) => ({
      rowIds: table.getRowModel().rows.map((row) => row.id),
      columnIds: drawnColumns(table)
        .map((column) => column.id)
        .filter((id) => specs.value.has(id)),
    }),
    isEditable(columnId, shown) {
      if (!canSave.value) return false;
      const spec = specs.value.get(columnId);
      if (!spec?.editor || spec.column.editable === false) return false;
      return !cellStateOf(shown, columnId).readOnly;
    },
  };
  provide(MATRIX_CONTEXT, context);
  return context;
}
