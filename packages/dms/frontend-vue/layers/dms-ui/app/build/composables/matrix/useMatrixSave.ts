import { shallowReactive } from "vue";
import type { JsonValue } from "#dms-core/app/types/json";
import { isNumber, isString } from "#dms-core/app/utils/type-check";
import type {
  BlockConflictMode,
  BlockSaveMode,
} from "../../../types/block-save.generated";
import type {
  MatrixChange,
  MatrixSaveResponse,
} from "../../../types/matrix.generated";
import type { Data } from "../../../types/table/base";
import type { BlockSaveLine, SaveFailure } from "../block-save/saveTypes";
import { useBlockSave } from "../block-save/useBlockSave";
import {
  inverseMatrixChanges,
  matrixKey,
  matrixKeyOf,
  mergeMatrixChanges,
  overwritesMatrixChange,
} from "./matrixValues";

/** What the save of a Matrix reads from its block. */
export interface MatrixSaveSource {
  saveUrl: () => string | undefined;
  rowIdKey: () => string;
  mode: () => BlockSaveMode;
  conflicts: () => BlockConflictMode | undefined;
  review: () => boolean;
  undoSeconds: () => number | undefined;
  /** How the toasts and the review name a change: its row, its column, its values before and after. */
  line: (change: MatrixChange) => BlockSaveLine;
  /** The message a request that failed as a whole leaves on each change. */
  failureText: (error: SaveFailure) => string;
}

/** A row as the last save answered it, over the listed row it answered for. */
interface AnsweredRow {
  listed: Data;
  row: Data;
}

/**
 * The save of a Matrix: its edits on the shared save core, posted to
 * `saveUrl`, and the rows the saves answered, which show on screen until the
 * table lists its rows again. A row stays as answered only while the listed
 * row it answered for is the one on screen: a new listing (a refresh, a
 * realtime patch, another user's change) shows through at once.
 */
export function useMatrixSave(source: MatrixSaveSource) {
  const { $authFetch } = useAuthFetch();
  const answered = shallowReactive(new Map<string, AnsweredRow>());
  const onScreen = new Map<string, { rowId: string; row: Data }>();

  const listedRow = (rowId: string): Data | undefined =>
    [...onScreen.values()].find((cell) => cell.rowId === rowId)?.row;

  function answer(rowId: string, change: (current: Data) => Data) {
    const listed = listedRow(rowId);
    if (!listed) return;
    const current = answered.get(rowId);
    answered.set(rowId, {
      listed,
      row: change(current?.listed === listed ? current.row : listed),
    });
  }

  function onAnswer(
    response: Partial<MatrixSaveResponse>,
    written: MatrixChange[],
  ): void {
    const rows = new Map<string, Data>();
    for (const row of response.rows ?? []) {
      const id = row[source.rowIdKey()];
      if (isString(id) || isNumber(id)) rows.set(String(id), row);
    }
    for (const [rowId, row] of rows) answer(rowId, () => row);
    for (const change of written) {
      if (rows.has(change.rowId)) continue;
      answer(change.rowId, (row) => ({
        ...row,
        [change.columnId]: change.value,
      }));
    }
  }

  const core = useBlockSave<MatrixChange, JsonValue, MatrixSaveResponse>({
    keyOf: matrixKeyOf,
    merge: mergeMatrixChanges,
    mode: source.mode,
    send: async (request) => {
      const url = source.saveUrl();
      if (!url) throw new Error("A Matrix without a saveUrl saves nothing");
      return $authFetch<MatrixSaveResponse>(url, {
        method: "POST",
        body: { ...request, conflicts: source.conflicts() ?? "overwrite" },
      });
    },
    describeError: source.failureText,
    describe: (edit) => source.line(edit.change),
    inverse: inverseMatrixChanges,
    overwrites: overwritesMatrixChange,
    undoSeconds: source.undoSeconds,
    review: source.review,
    onAnswer,
    showCurrent: (current, change) =>
      answer(change.rowId, (row) => ({ ...row, [change.columnId]: current })),
  });

  return {
    core,
    /** The row the grid shows for a listed row: the row a save answered for it, else the listed one. */
    shownRow: (rowId: string, listed: Data): Data => {
      const row = answered.get(rowId);
      return row?.listed === listed ? row.row : listed;
    },
    /** A cell draws `row` of the table: the grid learns which row is on screen, and lets go of a row answered for an older listing. */
    seen: (rowId: string, columnId: string, row: Data): void => {
      onScreen.set(matrixKey(rowId, columnId), { rowId, row });
      if (answered.get(rowId)?.listed !== row) answered.delete(rowId);
    },
    unseen: (rowId: string, columnId: string): void => {
      onScreen.delete(matrixKey(rowId, columnId));
    },
  };
}

export type MatrixSave = ReturnType<typeof useMatrixSave>;
