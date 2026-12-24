/**
 * The events a table view sends on the page, for a component that watches it.
 * `ROW_CLICK`, `ROW_ADD`, `ROW_EDIT`, `ROW_DELETE` and `EXPORT` are sent before
 * the action runs.
 */
export namespace TableViewEvents {
  /** A row is about to open: `row` holds it, unless a link opened the row. */
  export const ROW_CLICK = "DmsComponent.TableView.RowClick";
  /** The selection changed: `selectedIds` lists every selected row. */
  export const ROW_SELECT = "DmsComponent.TableView.RowSelect";
  /** Rows are about to be deleted, archived or restored: `ids` names them. */
  export const ROW_DELETE = "DmsComponent.TableView.RowDelete";
  /** The form that adds a row is about to open, before anything is saved. */
  export const ROW_ADD = "DmsComponent.TableView.RowAdd";
  /** The edit form of a row is about to open, before anything is saved. */
  export const ROW_EDIT = "DmsComponent.TableView.RowEdit";
  /** The column filters changed. */
  export const FILTER_CHANGE = "DmsComponent.TableView.FilterChange";
  export const SORT_CHANGE = "DmsComponent.TableView.SortChange";
  /** An export is about to start. `ids` is set when it covers a selection. */
  export const EXPORT = "DmsComponent.TableView.Export";
}

/** The functions a component of a table view can call on an event it watches. */
export namespace TableViewFunctions {
  /**
   * Opens the page a saved form page came from. The `new` and `edit` form pages
   * of a table view call it once they are saved.
   */
  export const CUSTOM_PAGE_FORM_SUCCESS =
    "DmsComponent.TableView.CustomPageFormSuccess";
}
