import { isDeepStrictEqual } from "node:util";
import type {
  BlockSaveConflict,
  BlockSaveRefusal,
} from "@antelopejs/interface-dms/base/block-save";
import type {
  MatrixChange,
  MatrixRow,
  MatrixSaveRequest,
  MatrixSaveResponse,
} from "@antelopejs/interface-dms/base/matrix-types";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";

/** The cells a demo save route stores, and what it refuses to put in them. */
export interface MatrixStore {
  /** The value stored in a cell, `undefined` when its row or its column does not exist. */
  read(rowId: string, columnId: string): JsonValue | undefined;
  write(rowId: string, columnId: string, value: JsonValue): void;
  /** Why the change is refused, `undefined` when the cell takes it. */
  refusal(change: MatrixChange): string | undefined;
  /** The rows as they stand once saved, for the grid to show in place of its own. */
  rows?(rowIds: string[]): MatrixRow[];
}

/** What a save wrote, and what the route answers. */
export interface MatrixSave {
  response: MatrixSaveResponse;
  written: MatrixChange[];
}

/**
 * Applies a save request the way the protocol says: a change whose cell is
 * gone or whose value the store refuses is named in `errors`, one whose cell
 * moved since the grid read it in `conflicts` (under `detect`, unless the
 * user chose to overwrite), and every other change is written.
 */
export function saveMatrixChanges(
  request: MatrixSaveRequest,
  store: MatrixStore,
): MatrixSave {
  const errors: BlockSaveRefusal[] = [];
  const conflicts: BlockSaveConflict<JsonValue>[] = [];
  const written: MatrixChange[] = [];
  const detecting = request.conflicts === "detect" && !request.overwrite;
  for (const [index, change] of request.changes.entries()) {
    const current = store.read(change.rowId, change.columnId);
    const refusal = current === undefined ? undefined : store.refusal(change);
    if (current === undefined) {
      errors.push({
        index,
        message: "This cell does not exist any more.",
        code: "notFound",
      });
    } else if (refusal !== undefined) {
      errors.push({ index, message: refusal, retryable: false });
    } else if (detecting && !isDeepStrictEqual(current, change.previous)) {
      conflicts.push({ index, current });
    } else {
      store.write(change.rowId, change.columnId, change.value);
      written.push(change);
    }
  }
  const rowIds = [...new Set(written.map((change) => change.rowId))];
  return {
    written,
    response: {
      ...(errors.length > 0 && { errors }),
      ...(conflicts.length > 0 && { conflicts }),
      ...(store.rows && rowIds.length > 0 && { rows: store.rows(rowIds) }),
    },
  };
}
