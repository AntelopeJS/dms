import { isVNode, type VNodeChild } from "vue";
import type { JsonValue } from "#dms-core/app/types/json";
import {
  isBoolean,
  isNull,
  isNumber,
  isObject,
  isString,
} from "#dms-core/app/utils/type-check";
import type {
  MatrixCellState,
  MatrixChange,
  MatrixTone,
} from "../../../types/matrix.generated";
import type { Data } from "../../../types/table/base";

/** What a row of the table holds under a column: whatever the route listed. */
export type RowValue = Data[string];

/** Whether two values hold the same data, objects by their members and lists by their items. */
export function jsonEquals(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => jsonEquals(item, b[index] ?? null))
    );
  }
  if (isNull(a) || isNull(b) || Array.isArray(b)) return false;
  if (!isObject(a) || !isObject(b)) return false;
  const members = Object.entries(a);
  return (
    members.length === Object.keys(b).length &&
    members.every(
      ([key, member]) =>
        Object.hasOwn(b, key) && jsonEquals(member, b[key] ?? null),
    )
  );
}

/**
 * What the route stores for a value a row or an editor holds: a date as its
 * ISO text, no `undefined`, and `null` for what JSON has no word for.
 */
export function jsonOf(value: RowValue): JsonValue {
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (isNull(value) || isString(value) || isBoolean(value)) return value;
  if (isNumber(value)) return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(jsonOf);
  if (!isObject(value)) return null;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, member]) => member !== undefined)
      .map(([key, member]) => [key, jsonOf(member)]),
  );
}

const TONES: ReadonlySet<RowValue> = new Set<MatrixTone>([
  "neutral",
  "primary",
  "success",
  "warning",
  "error",
  "info",
]);

const isTone = (value: RowValue): value is MatrixTone => TONES.has(value);

/** What the row says of one cell under `$cells`: its tone, and whether the route shuts it to edits. */
export function cellStateOf(row: Data, columnId: string): MatrixCellState {
  const cells = row.$cells;
  if (!isObject(cells) || isNull(cells)) return {};
  const state = Object.entries(cells).find(([key]) => key === columnId)?.[1];
  if (!isObject(state) || isNull(state)) return {};
  const tone = "tone" in state ? state.tone : undefined;
  const isReadOnly = "readOnly" in state && state.readOnly === true;
  return {
    ...(isTone(tone) && { tone }),
    ...(isReadOnly && { readOnly: true }),
  };
}

/** The value a row holds under `columnId`, `undefined` when it has none. */
export const valueAt = (row: Data, columnId: string): RowValue =>
  Object.hasOwn(row, columnId) ? row[columnId] : undefined;

/** The save core's key of a cell: what one write at a time applies to. */
export const matrixKey = (rowId: string, columnId: string): string =>
  JSON.stringify([rowId, columnId]);

/** The key of the cell a change edits. */
export const matrixKeyOf = (change: MatrixChange): string =>
  matrixKey(change.rowId, change.columnId);

/**
 * `later` over `earlier` on one cell: the later value, from the first
 * `previous`. `null` when the value is back where the edit started.
 */
export function mergeMatrixChanges(
  earlier: MatrixChange | undefined,
  later: MatrixChange,
): MatrixChange | null {
  const previous = earlier?.previous ?? later.previous;
  return jsonEquals(later.value, previous) ? null : { ...later, previous };
}

/** What writes the changes back as they were: the Undo of a save. */
export const inverseMatrixChanges = (written: MatrixChange[]): MatrixChange[] =>
  written.map((change) => ({
    ...change,
    value: change.previous,
    previous: change.value,
  }));

/** A conflicting change as it writes over `current`: it replaces what the route stores now. */
export const overwritesMatrixChange = (
  change: MatrixChange,
  current: JsonValue,
): MatrixChange => ({ ...change, previous: current });

/**
 * The text of what Vue draws as a child, for what reads text: a review line,
 * a screen reader. A component drawn with a text `label` (a DMS status pill,
 * a badge) reads as that label.
 */
export function textOfChild(child: VNodeChild): string {
  if (isNull(child) || child === undefined || isBoolean(child)) return "";
  if (isString(child) || isNumber(child)) return String(child);
  if (Array.isArray(child)) return child.map(textOfChild).join("");
  if (!isVNode(child)) return "";
  const { children, props } = child;
  if (isString(children)) return children;
  if (Array.isArray(children)) return textOfChild(children);
  const label: unknown = props?.label;
  return isString(label) ? label : "";
}
