import type { RequestContext } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import {
  type DataControllerInstance,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import { Parameters } from "@antelopejs/interface-data-api/components";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { TableViewMoveResult } from "@antelopejs/interface-dms/base/table-view";
import type { RowMove } from "@antelopejs/interface-dms/base/table-view/internal/data-functions";
import { storedRowIdKey } from "@antelopejs/interface-dms/base/table-view/internal/meta";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { isNumber } from "@antelopejs/interface-dms/utils/internal/type-check";
import { rowIdText } from "../../db";
import { ownValue, queued } from "../../utils";
import { buildFilteredQuery, resolveListScope } from "./search-route";

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const POSITION_STEP = 1;

type RowPosition = TableViewMoveResult["positions"][number];

/** A row as the list orders it. */
interface OrderedRow {
  id: string;
  /** Unset on a row that holds no position. */
  position: number | undefined;
}

/**
 * `count` increasing positions strictly between `low` and `high`: evenly
 * spread, or a step apart next to the only bound. None when the bounds leave
 * no room for them, or when there is no bound.
 */
function positionsBetween(
  count: number,
  low: number | undefined,
  high: number | undefined,
): number[] | undefined {
  const spread = (positionAt: (rank: number) => number) => {
    const positions = Array.from({ length: count }, (_, index) =>
      positionAt(index + 1),
    );
    const bounded = [low ?? -Infinity, ...positions, high ?? Infinity];
    return bounded.every((value, index) => !index || bounded[index - 1] < value)
      ? positions
      : undefined;
  };
  if (low !== undefined && high !== undefined) {
    if (low >= high) return undefined;
    const step = (high - low) / (count + 1);
    return spread((rank) => low + rank * step);
  }
  if (low !== undefined) return spread((rank) => low + rank * POSITION_STEP);
  if (high !== undefined) {
    return spread((rank) => high - (count + 1 - rank) * POSITION_STEP);
  }
  return undefined;
}

/**
 * The positions that put `id` at `index` of `rows`, the list without it: its
 * own alone when the rows around leave room, else with the fewest rows next to
 * it, on one side, that make room. Every row is numbered when none of the list
 * holds a position to start from.
 *
 * They are in the order to write them: the row farthest from the moved one
 * first and the moved row last, so that rows sharing a position keep their
 * order when a write is refused halfway.
 */
function positionsOfMove(
  rows: OrderedRow[],
  index: number,
  id: string,
): RowPosition[] {
  const renumber = (start: number, end: number, positions: number[]) => {
    const placed = (row: OrderedRow, rank: number): RowPosition => ({
      id: row.id,
      value: positions[rank],
    });
    const above = rows.slice(start, index).map(placed);
    const below = rows
      .slice(index, end)
      .map((row, rank) => placed(row, above.length + 1 + rank));
    return [
      ...above,
      ...below.toReversed(),
      { id, value: positions[above.length] },
    ];
  };
  for (let count = 0; count <= rows.length; count += 1) {
    for (const start of [index, index - count]) {
      const end = start + count;
      if (start < 0 || end > rows.length) continue;
      const positions = positionsBetween(
        count + 1,
        rows[start - 1]?.position,
        rows[end]?.position,
      );
      if (positions) return renumber(start, end, positions);
    }
  }
  return renumber(
    0,
    rows.length,
    Array.from({ length: rows.length + 1 }, (_, rank) => rank * POSITION_STEP),
  );
}

/**
 * The rows the list route answers `user` for the request, sorted on `field`:
 * the filters it sends, the ones the controller's list route imposes and the
 * archive view.
 */
async function readOrderedRows(
  controller: DataControllerInstance,
  ctx: RequestContext,
  field: string,
  user: User,
  permissions: Set<string>,
): Promise<OrderedRow[]> {
  const meta = GetDataControllerMeta(controller);
  const listCtx: Parameters.DataRequestContext<Parameters.ListParameters> = {
    ...ctx,
    dataAPIEntry: meta.endpoints.list,
  };
  const filters = Parameters.ExtractFilters(listCtx, meta);
  const { query } = buildFilteredQuery(
    await resolveListScope(
      controller,
      ctx,
      { filters, sortKey: field, sortDirection: "asc" },
      user,
      permissions,
    ),
  );
  const idField = storedRowIdKey(controller);
  const rows = await query.pluck(idField, field).run();
  return rows.map((row) => {
    const position = ownValue(row, field);
    return {
      id: rowIdText(row[idField]),
      position: isNumber(position) ? position : undefined,
    };
  });
}

export async function moveRowBetween(
  controller: DataControllerInstance,
  ctx: RequestContext,
  { id, field, after, before, write }: RowMove,
  user: User,
  permissions: Set<string>,
): Promise<RowPosition[]> {
  const { fields, schemaName, tableName } = GetDataControllerMeta(controller);
  assert(
    ownValue(fields, field)?.sortable,
    HTTP_BAD_REQUEST,
    "$dms.refusals.table.move_needs_sortable_field",
  );
  const list = [getRequestTenantId(ctx), schemaName, tableName, field];
  return queued(JSON.stringify(list), async () => {
    const listed = await readOrderedRows(
      controller,
      ctx,
      field,
      user,
      permissions,
    );
    const rows = listed.filter((row) => row.id !== id);
    const previous = rows.findIndex((row) => row.id === after);
    const next = rows.findIndex((row) => row.id === before);
    const index = previous === -1 ? next : previous + 1;
    assert(
      rows.length < listed.length && index !== -1,
      HTTP_NOT_FOUND,
      "$dms.refusals.table.row_not_found",
    );
    const positions = positionsOfMove(rows, index, id);
    for (const position of positions) await write(position);
    return positions;
  });
}
