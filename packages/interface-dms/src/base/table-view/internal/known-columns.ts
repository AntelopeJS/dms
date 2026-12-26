import type { TableViewMeta } from "../meta";

/**
 * Throws when a table view option names a column the controller lacks.
 *
 * @internal
 */
export function assertKnownColumns(
  controllerName: string,
  meta: Pick<TableViewMeta, "columns">,
  option: string,
  keys: string[],
): void {
  for (const key of keys) {
    if (!meta.columns[key]) {
      throw new Error(
        `TableView ${option} on ${controllerName} references unknown column "${key}"`,
      );
    }
  }
}
