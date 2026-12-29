import { HTTPResult } from "@antelopejs/interface-api";
import { z } from "zod";
import { Action, ComponentBuilder } from "../component";
import { limitBodyDepth } from "../utils/internal/body-depth";
import type { BlockConflictMode, BlockSaveMode } from "./block-save";
import { MATRIX_COMPONENT_NAME, MATRIX_ICON } from "./internal/matrix";
import {
  BLOCK_EDIT_ACTION,
  withholdSaveUrlWithoutEdit,
} from "./internal/save-grant";
import "./matrix-schema";
import type { MatrixChange, MatrixSaveRequest } from "./matrix-types";
import type { JsonValue } from "./types/json";
import { LIST_ACTION } from "./table-view/internal/auth";
import { configureSourceTable } from "./table-view/internal/source-table";
import type { TableViewOptionsSerialized } from "./table-view/options";
import type {
  TableViewSourceColumn,
  TableViewSourceOptions,
} from "./table-view/source";

/** A column of a `Matrix`: a source table's column, editable unless it says otherwise. */
export interface MatrixColumn extends TableViewSourceColumn {
  /** `false` makes the column read-only. Absent, the user can edit its cells. */
  editable?: boolean;
}

/**
 * The options `Matrix` takes: the list options of a source table that a grid
 * over a module's own routes uses, and the options of its save.
 */
export interface MatrixOptions extends Pick<
  TableViewSourceOptions,
  | "fetchUrl"
  | "rowIdKey"
  | "labelKey"
  | "capabilities"
  | "pageSize"
  | "tabs"
  | "defaultSort"
  | "realtimeTopic"
  | "rowActions"
> {
  /** The columns, keyed by row field, in their declared `order`. The `type` of a column is a DMS DataType. */
  columns: Record<string, MatrixColumn>;
  /**
   * Route receiving the changed cells, as a `MatrixSaveRequest`, and
   * answering a `MatrixSaveResponse`. Without it the grid is read-only. A
   * caller without the block's `edit` action is served no `saveUrl`.
   */
  saveUrl?: string;
  /** When changes reach `saveUrl`: at once (`immediate`, the default) or when the user saves (`staged`). */
  saveMode?: BlockSaveMode;
  /** In `staged` mode, the user reviews the list of changes before they are saved. Defaults to `false`. */
  review?: boolean;
  /** Seconds the user can undo a saved change for. Defaults to 6. `0` offers no Undo. */
  undoSeconds?: number;
  /** `detect` makes each change carry the value it replaces, and `saveUrl` can answer a conflict. `overwrite` is the default. */
  conflicts?: BlockConflictMode;
}

/** What a `Matrix` serves to the dashboard: a source table's options and its save options. */
export interface MatrixOptionsSerialized extends TableViewOptionsSerialized {
  /** The save route. Absent for a caller without the block's `edit` action. */
  saveUrl?: string;
  /** When changes reach `saveUrl`. Absent when the block did not set it. */
  saveMode?: BlockSaveMode;
  /** In `staged` mode, whether the user reviews the changes before saving. */
  review?: boolean;
  /** Seconds the user can undo a saved change for. */
  undoSeconds?: number;
  /** How the block treats a value that moved since it was read. */
  conflicts?: BlockConflictMode;
}

const MatrixSaveRequestSchema = z.preprocess(
  limitBodyDepth,
  z.object({
    changes: z.array(
      z.object({
        rowId: z.string(),
        columnId: z.string(),
        value: z.json(),
        previous: z.json(),
      }),
    ),
    force: z.boolean().optional(),
    overwrite: z.boolean().optional(),
    conflicts: z.enum(["overwrite", "detect"]).optional(),
  }),
) satisfies z.ZodType<MatrixSaveRequest>;

/** One column filter of the list query: `filter_<column>=<mode>:<value>`. */
export interface MatrixListFilter {
  /** Id of the column, as the block's `columns` key it. */
  column: string;
  /** The compare mode the column's DataType sent, such as `is`, `is_not` or `contains`. */
  mode: string;
  /** Everything after the first `:`, so a value may hold `:` itself. */
  value: string;
}

/**
 * The list query a `Matrix` sends its `fetchUrl`, read by
 * {@link readMatrixQuery}. A part the block's `capabilities` do not name is
 * never sent and reads as absent.
 */
export interface MatrixListQuery {
  /** The search box's text, trimmed. Absent when it is empty or not sent. */
  search?: string;
  /** The sorted column and its direction, in the shape of the `defaultSort` option. */
  sort?: { field: string; desc: boolean };
  /**
   * One filter per `filter_` entry. A key sent twice gives two filters: the
   * table sends one key per filter, and a row must pass all of them.
   */
  filters: MatrixListFilter[];
  /** The page asked for. Present when `limit` is sent, and `offset` defaults to 0. */
  page?: { offset: number; limit: number };
}

/** The params each `$dms.refusals.matrix` key fills its sentence with. */
interface MatrixRefusalParams {
  not_a_save_request: undefined;
  filter_invalid: { name: string; text: string };
  page_invalid: { name: string; text: string };
  sort_direction_invalid: { text: string };
  column_not_editable: { column: string };
}

const HTTP_BAD_REQUEST = 400;
const FILTER_PREFIX = "filter_";
const FILTER_SEPARATOR = ":";
const WHOLE_NUMBER = /^\d+$/;

function refuse<Key extends keyof MatrixRefusalParams>(
  key: Key,
  params: MatrixRefusalParams[Key],
): never {
  throw new HTTPResult(HTTP_BAD_REQUEST, {
    message: `$dms.refusals.matrix.${key}`,
    params,
  });
}

function readFilter(name: string, text: string): MatrixListFilter {
  const column = name.slice(FILTER_PREFIX.length);
  const separator = text.indexOf(FILTER_SEPARATOR);
  if (column === "" || separator < 0) refuse("filter_invalid", { name, text });
  return {
    column,
    mode: text.slice(0, separator),
    value: text.slice(separator + FILTER_SEPARATOR.length),
  };
}

function readWholeNumber(
  query: URLSearchParams,
  name: string,
  least: number,
): number | undefined {
  const text = query.get(name);
  if (text === null) return undefined;
  const value = WHOLE_NUMBER.test(text) ? Number(text) : Number.NaN;
  if (!Number.isSafeInteger(value) || value < least) {
    refuse("page_invalid", { name, text });
  }
  return value;
}

function readSort(query: URLSearchParams): MatrixListQuery["sort"] {
  const field = query.get("sortKey");
  if (!field) return undefined;
  const direction = query.get("sortDirection") ?? "asc";
  if (direction !== "asc" && direction !== "desc") {
    refuse("sort_direction_invalid", { text: direction });
  }
  return { field, desc: direction === "desc" };
}

/**
 * Reads the list query a `Matrix` sends its `fetchUrl`: its search, its sort,
 * its `filter_<column>` filters and its page. A list route hands the query
 * to its own lookup.
 *
 * A key the list does not send is ignored. A filter with no `<mode>:`, a
 * page that is not whole numbers (`limit` at least 1) and a `sortDirection`
 * other than `asc` or `desc` are refused with a 400. The page size is not
 * capped: the dashboard asks for as many rows as it has loaded so far, so a
 * route that must cap it does so itself.
 *
 * @example
 * ```typescript
 * @Get("/")
 * list(@Context() ctx: RequestContext) {
 *   const { search, sort, filters, page } = readMatrixQuery(ctx.url.searchParams);
 *   return findStock({ search, sort, filters, page });
 * }
 * ```
 */
export function readMatrixQuery(query: URLSearchParams): MatrixListQuery {
  const search = query.get("search")?.trim();
  const sort = readSort(query);
  const offset = readWholeNumber(query, "offset", 0);
  const limit = readWholeNumber(query, "limit", 1);
  return {
    ...(search && { search }),
    ...(sort && { sort }),
    filters: [...query.entries()]
      .filter(([name]) => name.startsWith(FILTER_PREFIX))
      .map(([name, text]) => readFilter(name, text)),
    ...(limit !== undefined && { page: { offset: offset ?? 0, limit } }),
  };
}

/**
 * Reads the body a `Matrix` posts to its `saveUrl`. A body that is no save
 * request (a change with no cell, a value JSON cannot carry, an unknown
 * `conflicts` mode) is refused with a 400, and so is one that nests arrays and
 * objects more than 64 levels deep.
 *
 * Pass the grid the route saves for as `grid`: a change of a column the grid
 * does not declare, or declares `editable: false`, is refused with a 400 too.
 * The route itself checks what it alone knows: a cell it lists as `readOnly`,
 * and the value a column takes.
 *
 * @example
 * ```typescript
 * const request = readSaveRequest(body, StockPage.grid);
 * ```
 */
export function readSaveRequest(
  body: unknown,
  grid?: Pick<MatrixBuilder, "editableColumns">,
): MatrixSaveRequest {
  const parsed = MatrixSaveRequestSchema.safeParse(body);
  if (!parsed.success) refuse("not_a_save_request", undefined);
  const refused =
    grid &&
    parsed.data.changes.find(
      ({ columnId }) => !grid.editableColumns.includes(columnId),
    );
  if (refused) refuse("column_not_editable", { column: refused.columnId });
  return parsed.data;
}

function isJsonObject(value: JsonValue): value is { [key: string]: JsonValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameJson(a: JsonValue, b: JsonValue): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => sameJson(item, b[index] ?? null))
    );
  }
  if (isJsonObject(a) && isJsonObject(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every(
        (key) =>
          Object.hasOwn(b, key) && sameJson(a[key] ?? null, b[key] ?? null),
      )
    );
  }
  return a === b;
}

/**
 * Whether a save route must answer a conflict for `change` instead of writing
 * it. That is so when the request has `conflicts: "detect"`, does not set
 * `overwrite`, and `current` (what the route stores now) is not the
 * `previous` the edit started from. The two values are compared as JSON, with
 * the order of object keys ignored. `force` plays no part: it means the user
 * accepted the route's `confirm` question.
 *
 * @example
 * ```typescript
 * if (isMatrixConflict(request, change, stored)) {
 *   conflicts.push({ index, current: stored });
 * }
 * ```
 */
export function isMatrixConflict(
  request: MatrixSaveRequest,
  change: MatrixChange,
  current: JsonValue,
): boolean {
  return (
    request.conflicts === "detect" &&
    !request.overwrite &&
    !sameJson(current, change.previous)
  );
}

/** The builder of a `Matrix`. */
export class MatrixBuilder extends ComponentBuilder<MatrixOptionsSerialized> {
  /**
   * The action that lets a caller edit the grid. A module guards its save
   * route with it: `@AuthUserWithPermission(MyPage.grid.editAction)`.
   */
  readonly editAction = new Action(
    BLOCK_EDIT_ACTION,
    {
      title: "$dms.matrix.action_edit",
      icon: "i-ph-pencil-simple",
      dependencies: [LIST_ACTION],
    },
    this,
  );

  /** The ids of the columns whose cells the user can edit. */
  readonly editableColumns: readonly string[];

  constructor(columns: Record<string, MatrixColumn> = {}) {
    super(MATRIX_COMPONENT_NAME);
    this.editableColumns = Object.keys(columns).filter(
      (id) => columns[id]?.editable !== false,
    );
    this._actions[BLOCK_EDIT_ACTION] = this.editAction;
  }
}

/**
 * An editable grid over a module's own routes.
 *
 * Use a Matrix where a module screen would otherwise build its own grid of
 * inputs, such as records, quantities by size and store, or a weekly roster.
 * The rows come from `fetchUrl` as they do for `TableView.fromSource`, with
 * the same list query and toolbar. A changed cell goes to `saveUrl`. Only a
 * caller holding the block's `edit` action is served `saveUrl`, and the
 * route guards itself with `editAction`.
 *
 * @example
 * ```typescript
 * Matrix({
 *   fetchUrl: "/api/stock",
 *   saveUrl: "/api/stock/save",
 *   rowIdKey: "id",
 *   labelKey: "store",
 *   columns: {
 *     store: { name: "Store", type: new DefaultDataTypes.StringType(), editable: false },
 *     size40: { name: "40", type: new DefaultDataTypes.NumberType({ min: 0, step: 1 }) },
 *   },
 * })
 * ```
 *
 * @docsApi
 */
export function Matrix(options: MatrixOptions): MatrixBuilder {
  return configureSourceTable(new MatrixBuilder(options.columns), options, {
    where: `Matrix(${options.fetchUrl})`,
    meta: { name: "Matrix", icon: MATRIX_ICON },
    columnFields: (column) => ({ editable: column.editable !== false }),
    served: (source) => ({
      ...source,
      ...(options.saveUrl !== undefined && { saveUrl: options.saveUrl }),
      ...(options.saveMode !== undefined && { saveMode: options.saveMode }),
      ...(options.review !== undefined && { review: options.review }),
      ...(options.undoSeconds !== undefined && {
        undoSeconds: options.undoSeconds,
      }),
      ...(options.conflicts !== undefined && { conflicts: options.conflicts }),
    }),
    filter: withholdSaveUrlWithoutEdit,
  });
}
