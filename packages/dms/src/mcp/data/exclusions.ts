import { Logging } from "@antelopejs/interface-core/logging";
import { readAiExclusions } from "../../db/models/aiExclusions.model";
import { type DataTable, redactedColumn } from "./layouts";
import { DataRefusal } from "./refusal";

const HTTP_SERVICE_UNAVAILABLE = 503;
const QUERY_MARK = "?";

/** The refusal reason when a workspace's exclusions cannot be read. */
export const EXCLUSIONS_UNAVAILABLE = "exclusions_unavailable";

/** The fields a workspace keeps from AI, by the data route they are read from. */
export type ExcludedFields = ReadonlyMap<string, ReadonlySet<string>>;

/** A route as an exclusion names it: its path, without a query string. */
export function routePath(route: string): string {
  const mark = route.indexOf(QUERY_MARK);
  return mark === -1 ? route : route.slice(0, mark);
}

/** The data route a table reads: a source table's `fetchUrl`, else its location. */
export function dataRouteOf(table: Pick<DataTable, "location" | "source">) {
  return routePath(table.source?.fetchUrl ?? table.location);
}

/**
 * The workspace's exclusions, read anew for every tool call so that a change
 * applies at once.
 *
 * @throws DataRefusal when they cannot be read: the data tools then answer
 * nothing rather than answer without them.
 */
export async function readExcludedFields(
  tenantId: string,
  read: typeof readAiExclusions = readAiExclusions,
): Promise<ExcludedFields> {
  try {
    const byRoute = new Map<string, Set<string>>();
    for (const { route, fields } of await read(tenantId)) {
      const excluded = byRoute.get(route) ?? new Set<string>();
      for (const field of fields) excluded.add(field);
      byRoute.set(route, excluded);
    }
    return byRoute;
  } catch (error) {
    Logging.Error("[DMS] the workspace's AI exclusions are unreadable:", error);
    throw new DataRefusal(
      HTTP_SERVICE_UNAVAILABLE,
      EXCLUSIONS_UNAVAILABLE,
      "The workspace's list of fields hidden from AI cannot be read, so no data can be read right now. Tell the user and do not guess the data.",
    );
  }
}

/**
 * A table as the data tools serve it: the columns its workspace excludes
 * marked redacted, besides those its code marks `ai: false`, and its
 * free-text search off when any column is redacted, since a search may match
 * the hidden field.
 */
export function withExclusions(
  table: DataTable,
  excluded: ExcludedFields,
): DataTable {
  const fields = excluded.get(dataRouteOf(table)) ?? new Set<string>();
  const columns = table.columns.map((column) =>
    fields.has(column.field) && column.redacted !== true
      ? redactedColumn(column)
      : column,
  );
  const hasRedacted = columns.some((column) => column.redacted === true);
  return {
    ...table,
    searchable: table.searchable && !hasRedacted,
    columns,
  };
}

/** The fields of a table whose values no AI agent reads. */
export function redactedFields(table: DataTable): ReadonlySet<string> {
  return new Set(
    table.columns
      .filter((column) => column.redacted === true)
      .map((column) => column.field),
  );
}
