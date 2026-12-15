/**
 * How an editable cell shows it is one. `hover` draws the value and frames it
 * as its input while the pointer is over it. `always` draws the input itself.
 */
export type TableViewInlineEditInputs = "hover" | "always";

/**
 * How a table view edits its cells in place. See
 * {@link TableViewOptions.inlineEdit}.
 *
 * A click on a cell turns it into its field's input. Enter or leaving the
 * cell saves it, and Escape restores the value. A pick in a select or a date
 * picker saves. A switch or a checkbox saves as it toggles and opens no
 * input. The click edits the cell and does not open the row. A click
 * anywhere else on the row still does.
 *
 * A cell is edited in place when its column is listed, its field is in the
 * edit form and writable there, the field is not localized, and the edit form
 * draws it with a simple input. A simple input is a text, email, phone or URL
 * input, a number, price or percentage, a switch or checkbox, a single select
 * or segmented select, a single date, a time or a colour. Any other column
 * keeps its display and is edited through the edit form. That covers a
 * relation, rich text, code, files, images, a list, an address, key-values
 * and tags. A row the `edit` action's `rule` refuses keeps its display. So
 * does a field its `disabledWhen` makes read-only or its `visibleWhen` hides,
 * evaluated on the listed row.
 *
 * It runs on the grid and the `grouped` display. The board and the cards keep
 * their display.
 *
 * It needs the `edit` action. A caller without it gets the read-only grid.
 * `TableView.fromSource` ignores it, because a source has no edit route.
 *
 * An inline edit sends the field alone (`PUT <location>/edit?id=<id>` with
 * that field), not the edit form around it. The watches `forms.edit` declares
 * on the form's builder do not run, so a field they would set stays as it
 * was. The form's own submit defaults do not run either. A rule the data must
 * keep belongs to the column (`disabledWhen`, `visibleWhen`) or to a guard,
 * which the edit route enforces on every write.
 */
export interface TableViewInlineEditOptions {
  /** Defaults to `hover`. See {@link TableViewInlineEditInputs}. */
  inputs?: TableViewInlineEditInputs;
}
