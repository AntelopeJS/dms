import type { TableViewOptions } from "../options";

/**
 * The grouped display pins the rows `pinnedRows` accepts: it needs that rule.
 * @internal
 */
export function validateGroupedPinned<T extends object>(
  controllerName: string,
  options: Pick<TableViewOptions<T>, "grouped" | "pinnedRows">,
): void {
  const { grouped } = options;
  if (!grouped?.pinned && grouped?.pinnedLabel === undefined) return;
  if (!grouped.pinned) {
    throw new Error(
      `TableView grouped on ${controllerName} names a pinnedLabel without pinned: true`,
    );
  }
  if (!options.pinnedRows) {
    throw new Error(
      `TableView grouped on ${controllerName} pins rows, but declares no pinnedRows rule`,
    );
  }
}
