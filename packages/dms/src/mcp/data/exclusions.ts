import { Logging } from "@antelopejs/interface-core/logging";
import { readAiExclusions } from "../../db";
import type { BlockRefusal } from "./blocks";
import { ROW_ID_FIELD } from "./constants";
import { figureFieldsOf } from "./figure-fields";
import { type DataTable, redactedColumn, routePath } from "./layouts";
import { DataRefusal } from "./refusal";

const HTTP_SERVICE_UNAVAILABLE = 503;

/** The refusal reason when a workspace's exclusions cannot be read. */
export const EXCLUSIONS_UNAVAILABLE = "exclusions_unavailable";

/** The fields a workspace keeps from AI, by the data route they are read from. */
export type ExcludedFields = ReadonlyMap<string, ReadonlySet<string>>;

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
 * Why no agent reads a block's figures: nothing declares the stored fields
 * they come from, or one of these fields is hidden from AI, by its code or by
 * the workspace on the route of its resource.
 */
function figuresRefusal(
  table: DataTable,
  excluded: ExcludedFields,
): BlockRefusal | undefined {
  const fields = figureFieldsOf(dataRouteOf(table));
  if (fields === undefined) {
    return {
      reason: "undeclared_fields",
      detail:
        "This block's route does not declare the fields its figures come from, so one may be hidden from AI: tell the user to look at it on the page. A developer declares them with `computedFrom` in `RegisterDataSource`.",
    };
  }
  const isHidden = fields.some(
    ({ route, names, isHiddenInCode }) =>
      isHiddenInCode ||
      names.some((name) => excluded.get(route)?.has(name) === true),
  );
  if (!isHidden) return undefined;
  return {
    reason: "redacted",
    detail:
      "This block's figures come from a field hidden from AI. Answer without them, and tell the user they are hidden from AI.",
  };
}

/** A block as the data tools serve it: one no agent may read keeps its place on the page, every column redacted. */
function withBlockExclusions(
  table: DataTable,
  excluded: ExcludedFields,
): DataTable {
  if (table.block === undefined) return table;
  const refusal = table.block.refusal ?? figuresRefusal(table, excluded);
  if (refusal === undefined) return table;
  return {
    ...table,
    columns: table.columns.map(redactedColumn),
    block: { ...table.block, refusal },
  };
}

/**
 * A table as the data tools serve it: the columns its workspace excludes
 * marked redacted, besides those its code marks `ai: false`, an excluded row
 * id included though the table does not list it, since its rows hold it, and its
 * free-text search off when its workspace excludes any field of its route,
 * listed or not, or any column is redacted, since a search may match the
 * hidden field. A block whose figures come from a hidden field is refused
 * whole.
 */
export function withExclusions(
  served: DataTable,
  excluded: ExcludedFields,
): DataTable {
  const table = withBlockExclusions(served, excluded);
  const fields = excluded.get(dataRouteOf(table)) ?? new Set<string>();
  const columns = table.columns.map((column) =>
    fields.has(column.field) && column.redacted !== true
      ? redactedColumn(column)
      : column,
  );
  if (
    table.block === undefined &&
    fields.has(ROW_ID_FIELD) &&
    !columns.some((column) => column.field === ROW_ID_FIELD)
  ) {
    columns.push(
      redactedColumn({
        field: ROW_ID_FIELD,
        sortable: false,
        filterModes: [],
      }),
    );
  }
  const hasRedacted = columns.some((column) => column.redacted === true);
  return {
    ...table,
    searchable: table.searchable && !hasRedacted && fields.size === 0,
    columns,
  };
}
