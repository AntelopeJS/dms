import type { MatrixRow } from "@antelopejs/interface-dms/base/matrix-types";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";
import type { z } from "zod";
import { ownEntry } from "../own-entry";
import type { MatrixStore } from "./save";

/** One column of a demo grid: how a row's cell is read, checked and written. */
export interface CellColumn<Row> {
  read(row: Row): JsonValue;
  /** Why the cell does not take `raw`, `undefined` when it does. */
  refusal(row: Row, raw: JsonValue): string | undefined;
  write(row: Row, raw: JsonValue): void;
}

/** How a select option of a demo grid is labelled and coloured. */
export interface OptionStyle {
  label: string;
  textColor?: string;
}

/** How a cell is read from a row and written back, and when it is locked. */
interface CellAccess<Row, Value> {
  get(row: Row): JsonValue;
  set(row: Row, value: Value): void;
  /** Why the row's cell takes no edit at all, `undefined` when it takes one. */
  locked?(row: Row): string | undefined;
}

const UNEDITABLE = "This column cannot be edited.";

/** A column whose cells take what `schema` parses, and refuse the rest with its message. */
export function cellColumn<Row, Value>(
  schema: z.ZodType<Value>,
  access: CellAccess<Row, Value>,
): CellColumn<Row> {
  return {
    read: (row) => access.get(row),
    refusal: (row, raw) => {
      const locked = access.locked?.(row);
      if (locked) return locked;
      const parsed = schema.safeParse(raw);
      return parsed.success
        ? undefined
        : (parsed.error.issues[0]?.message ?? "This value is refused.");
    },
    write: (row, raw) => {
      const parsed = schema.safeParse(raw);
      if (parsed.success) access.set(row, parsed.data);
    },
  };
}

/** A column that shows a value and refuses every edit of it. */
export function readOnlyColumn<Row>(
  get: (row: Row) => JsonValue,
): CellColumn<Row> {
  return {
    read: get,
    refusal: () => UNEDITABLE,
    write: () => undefined,
  };
}

/**
 * The store of a grid whose rows are `rows`: each cell is read, checked and
 * written by the column named in the change. `served` gives the rows as they
 * stand once saved.
 */
export function rowsStore<Row extends { id: string }>(
  rows: readonly Row[],
  columns: Readonly<Record<string, CellColumn<Row>>>,
  served?: (rowIds: string[]) => MatrixRow[],
): MatrixStore {
  const cell = (rowId: string, columnId: string) => {
    const row = rows.find((candidate) => candidate.id === rowId);
    const column = ownEntry(columns, columnId);
    return row && column ? { row, column } : undefined;
  };
  return {
    read: (rowId, columnId) => {
      const found = cell(rowId, columnId);
      return found ? found.column.read(found.row) : undefined;
    },
    write: (rowId, columnId, value) => {
      const found = cell(rowId, columnId);
      if (found) found.column.write(found.row, value);
    },
    refusal: ({ rowId, columnId, value }) => {
      const found = cell(rowId, columnId);
      return found ? found.column.refusal(found.row, value) : UNEDITABLE;
    },
    rows: served,
  };
}
