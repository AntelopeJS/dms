import type {
  FormField,
  FormFieldOrGroup,
} from "../../../../composables/form/types/field";
import type { TableViewColumn } from "../../../../composables/table-view/types/column";
import type { TableViewInlineEditConfig } from "../../../../composables/table-view/types/config";
import {
  type CellEditorSpec,
  resolveCellEditor,
} from "../../cell-editing/cellEditor";
import { flattenFields } from "../../form/useFormModel";

/** A column edited in place: its form field and how its cell saves. */
export interface InlineEditColumn {
  columnId: string;
  field: FormField;
  editor: CellEditorSpec;
}

/** Where `inlineEdit` draws an editable cell's input: hovered, or at rest. */
export function inlineEditInputs(
  inlineEdit: boolean | TableViewInlineEditConfig | undefined,
): "hover" | "always" {
  if (inlineEdit === undefined || inlineEdit === true || inlineEdit === false)
    return "hover";
  return inlineEdit.inputs ?? "hover";
}

/**
 * The columns the grid edits in place, by column id: listed, in the edit
 * form (the fields it leaves out are hidden there) and drawn there by a
 * simple input. None without the option or without an edit form, which the
 * server leaves out for a caller without the edit action.
 */
export function resolveInlineEditColumns(
  inlineEdit: boolean | TableViewInlineEditConfig | undefined,
  editFields: ReadonlyArray<FormFieldOrGroup> | undefined,
  columns: ReadonlyArray<
    Pick<TableViewColumn, "id" | "accessorKey" | "listable">
  >,
): Map<string, InlineEditColumn> {
  const resolved = new Map<string, InlineEditColumn>();
  if (!inlineEdit || !editFields) return resolved;
  const fields = new Map(
    flattenFields([...editFields]).map((field) => [field.id, field]),
  );
  for (const column of columns) {
    if (!column.listable) continue;
    const field = fields.get(column.accessorKey);
    const editor = field && resolveCellEditor(field);
    if (!field || !editor) continue;
    const columnId = column.id ?? column.accessorKey;
    resolved.set(columnId, { columnId, field, editor });
  }
  return resolved;
}
