/** @internal @packageDocumentation */
import type {
  BulkRowActionConfig,
  RowActionConfig,
  AddRowActionConfig,
  CustomRowAction,
  RowActionConfigSerialized,
  CustomRowActionSerialized,
} from "../../types/row-action";

/**
 * The actions of each row of a table view. A built-in action takes `true`,
 * `false`, or a configuration that keeps it on unless `isEnabled` is `false`.
 *
 * An action left unset is on for a user who holds its permission. A user who
 * does not hold it is never served the action. The `rule` of an action keeps it
 * off the rows it refuses, and the edit, delete, archive and restore routes
 * enforce it too.
 *
 * Only one table view may write over a data controller: a page mounting a second
 * one fails to register with a `WritingTableViewConflictError`. A table view
 * writes as soon as it leaves on one of `add`, `duplicate`, `edit`, `delete`,
 * `archive` and `restore` that the controller offers.
 */
export interface TableViewRowActionOptions<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published default accepts module-owned rows.
  T extends object = Record<string, unknown>,
> {
  /**
   * Delete action configuration. In archive mode it is offered on the archived
   * rows only.
   * @example true
   * @example { isEnabled: true, rule: { field: 'status', notEquals: 'completed' } }
   */
  delete?: boolean | BulkRowActionConfig<T>;
  /**
   * Archive action configuration. Offered with `archiveMode` only, on the rows
   * not archived yet.
   */
  archive?: boolean | BulkRowActionConfig<T>;
  /**
   * Restore action configuration. Offered with `archiveMode` only, on the
   * archived rows.
   */
  restore?: boolean | BulkRowActionConfig<T>;
  /**
   * Duplicate action configuration. It opens the add form filled in from the
   * row, and needs the permission to add.
   * @example true
   * @example { isEnabled: true, rule: { field: 'template', equals: true } }
   */
  duplicate?: boolean | RowActionConfig<T>;
  /**
   * Details/view action configuration. It opens the row read-only. It is left
   * out while `edit` is offered on every row.
   * @example true
   * @example { isEnabled: true, rule: { field: 'published', equals: true } }
   */
  details?: boolean | RowActionConfig<T>;
  /**
   * Edit action configuration
   * @example true
   * @example { isEnabled: true, rule: { field: 'locked', equals: false } }
   */
  edit?: boolean | RowActionConfig<T>;
  /**
   * Copy link action configuration. It copies a link that opens the row, and
   * needs the permission to view a row.
   */
  copyLink?: boolean | RowActionConfig<T>;
  /**
   * Add/new row action configuration; `placement: "header"` draws its button
   * in the page header instead of the toolbar.
   */
  add?: boolean | AddRowActionConfig<T>;
  /**
   * Enable the row selection feature, off by default. The checkboxes show only
   * to a user who can delete, archive, restore or export rows.
   */
  hasSelection?: boolean;
  /**
   * Custom row actions. A label may name the row's fields in braces
   * (`"Translate {name}"`), as a translation's parameters; a `$` key's
   * translation receives them as parameters.
   */
  custom?: CustomRowAction<T>[];
  /**
   * Accessible name of the ⋯ button opening a row's menu of actions, its
   * `{field}` braces filled from the row (`"Actions for {name}"`). `$`: an
   * i18n key, whose translation receives the row's fields as parameters.
   * Defaults to "Actions for <label>" with `labelKey`, "Row actions" without.
   */
  menuLabel?: string;
}

/**
 * The row actions as they reach the client. An action the caller lacks the
 * permission for is `false`.
 */
export interface TableViewRowActionOptionsSerialized {
  delete?: boolean | RowActionConfigSerialized;
  /** Unset without `archiveMode`. */
  archive?: boolean | RowActionConfigSerialized;
  /** Unset without `archiveMode`. */
  restore?: boolean | RowActionConfigSerialized;
  /**
   * Whether the caller may list the archived rows, by the `viewArchived`
   * permission. Unset without `archiveMode`.
   */
  showArchived?: boolean;
  duplicate?: boolean | RowActionConfigSerialized;
  details?: boolean | RowActionConfigSerialized;
  edit?: boolean | RowActionConfigSerialized;
  copyLink?: boolean | RowActionConfigSerialized;
  add?: boolean | RowActionConfigSerialized;
  hasSelection?: boolean;
  custom?: CustomRowActionSerialized[];
  menuLabel?: string;
}
