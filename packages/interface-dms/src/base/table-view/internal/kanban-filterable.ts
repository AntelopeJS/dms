import { GetMetadata } from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import type { TableViewMeta } from "../meta";
import type { KanbanOptions } from "./option-displays";

const warnedUnfilterableBoards = new Set<string>();

/**
 * Warns, once per page, table and column, about a kanban board grouped on a
 * column that is not filterable: its columns read their rows with
 * `filter_<field>`, so each would list every row.
 *
 * @internal
 */
export function warnIfKanbanColumnUnfilterable(
  pageId: string,
  controllerName: string,
  meta: TableViewMeta,
  kanban: KanbanOptions | undefined,
): void {
  if (!kanban) return;
  const { groupByField } = kanban;
  if (GetMetadata(meta.target, DataAPIMeta).filters[groupByField]) return;
  const key = `${pageId} ${controllerName} ${groupByField}`;
  if (warnedUnfilterableBoards.has(key)) return;
  warnedUnfilterableBoards.add(key);
  Logging.Warn(
    `[DMS] Page "${pageId}": the kanban board of TableView on ${controllerName} groups on "${groupByField}", which is not filterable: every column would list every row. Declare the column \`filterable: true\`.`,
  );
}
