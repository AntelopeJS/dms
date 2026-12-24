import type { TableViewRowActionOptions } from "../table-view";
import type { RowActionConfig, RowActionRule } from "../types/row-action";
import { isObject } from "../../utils/internal/type-check";

type ArchiveModeAction =
  | "edit"
  | "duplicate"
  | "archive"
  | "restore"
  | "delete";

/**
 * The row actions of a table view in archive mode: `edit`, `duplicate` and
 * `archive` on live rows, `restore` and `delete` on archived ones. A row is
 * archived when its `archiveField` is `true`.
 *
 * An action left unset is turned on with that rule. A `rule` of its own is
 * kept: the row must pass both. An action turned off stays off. The other
 * actions are left as they are.
 *
 * `TableView` calls it when `archiveMode` is set. Call it only for row actions
 * a module assembles without `TableView`.
 *
 * @returns New options; `rowActions` is not changed.
 */
export function applyArchiveModeDefaultRules<T extends object>(
  rowActions: TableViewRowActionOptions<T> | undefined,
  archiveField: string,
): TableViewRowActionOptions<T> | undefined {
  const result: TableViewRowActionOptions<T> = { ...rowActions };

  // SAFETY: The rules are RowActionRule<T> exactly when archiveField names a member of T whose declared type admits true. The table-view factory, the one caller in this package, passes meta.archiveField, the member @ArchiveField decorated, which the archive filter compares with the boolean true; nothing checks that member's declared type, and a module calling this helper with another string breaks the claim.
  const rules = [
    ["edit", { field: archiveField, notEquals: true }],
    ["duplicate", { field: archiveField, notEquals: true }],
    ["archive", { field: archiveField, notEquals: true }],
    ["restore", { field: archiveField, equals: true }],
    ["delete", { field: archiveField, equals: true }],
  ] as Array<[ArchiveModeAction, RowActionRule<T>]>;

  for (const [actionKey, defaultRule] of rules) {
    const userConfig = rowActions?.[actionKey];

    if (userConfig === undefined) {
      result[actionKey] = {
        isEnabled: true,
        rule: defaultRule,
      } satisfies RowActionConfig<T>;
      continue;
    }

    if (
      userConfig === false ||
      (isObject(userConfig) && userConfig.isEnabled === false)
    ) {
      continue;
    }

    if (userConfig === true) {
      result[actionKey] = {
        isEnabled: true,
        rule: defaultRule,
      } satisfies RowActionConfig<T>;
      continue;
    }

    if (isObject(userConfig)) {
      result[actionKey] = {
        ...userConfig,
        rule: userConfig.rule
          ? { and: [defaultRule, userConfig.rule] }
          : defaultRule,
      } satisfies RowActionConfig<T>;
    }
  }

  return result;
}
