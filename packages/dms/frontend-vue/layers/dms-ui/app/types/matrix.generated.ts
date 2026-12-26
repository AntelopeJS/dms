/**
 * What a `Matrix` reads from its `fetchUrl` and posts to its `saveUrl`: its
 * rows, the state the route gives some of their cells, the changes of its
 * cells, and the route's answer. The save follows the block save protocol of
 * `./block-save`.
 *
 * This module imports types alone, so the dashboard's layer keeps a copy.
 *
 * Copied from interface-dms's `base/matrix-types.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type { BlockSaveRequest, BlockSaveResponse } from "./block-save.generated";
import type { JsonValue } from "#dms-core/app/types/json";

/** The tones a route may give a cell. */
export type MatrixTone =
  | "neutral"
  | "primary"
  | "success"
  | "warning"
  | "error"
  | "info";

/** What the route says of one cell, besides its value. */
export interface MatrixCellState {
  /** Tints the cell: a low stock in `warning`. */
  tone?: MatrixTone;
  /** The user cannot edit the cell: a size the store does not carry. */
  readOnly?: boolean;
}

/** The state of some cells of a row, by column id. */
export type MatrixCells = Record<string, MatrixCellState>;

/**
 * A row as `fetchUrl` lists it in `results`: its values by column id, its id
 * under the block's `rowIdKey`, and under `$cells` the state of the cells
 * the route says something of.
 */
export interface MatrixRow {
  /** A cell it does not name has no tone, and is editable when its column is. */
  $cells?: MatrixCells;
  [field: string]: JsonValue | MatrixCells | undefined;
}

/** One edited cell, as `saveUrl` receives it. */
export interface MatrixChange {
  /** The row's value under the block's `rowIdKey`, as a text. */
  rowId: string;
  /** The key of the column in the block's `columns`. */
  columnId: string;
  value: JsonValue;
  /** The value the edit started from. The route compares it with what it stores under `conflicts: "detect"`. */
  previous: JsonValue;
}

/** What a `Matrix` posts to its `saveUrl`. */
export type MatrixSaveRequest = BlockSaveRequest<MatrixChange>;

/**
 * What `saveUrl` answers. A conflict's `current` is the value the route
 * stores now. Each row of `rows` replaces the row of its id on screen until
 * the grid reads its rows again: the values and tones the save changed.
 */
export interface MatrixSaveResponse extends BlockSaveResponse<JsonValue> {
  rows?: MatrixRow[];
}
