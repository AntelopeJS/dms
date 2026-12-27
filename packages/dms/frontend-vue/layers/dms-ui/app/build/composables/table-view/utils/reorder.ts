import { get } from "@nuxt/ui/runtime/utils/index.js";

/** A row's new position value, saved by a partial edit. */
export interface ReorderEdit {
  id: string;
  value: number;
}

/** Whether the list holds rows before and after the page listed. */
export interface RowsBeyondPage {
  before: boolean;
  after: boolean;
}

export type ReorderRow = NonNullable<Parameters<typeof get>[0]>;

const POSITION_STEP = 1;

/** The rows with the one at `from` moved to `to`. */
export function moveRow<T>(rows: readonly T[], from: number, to: number): T[] {
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}

const positionOf = (
  row: ReorderRow | undefined,
  field: string,
): number | undefined => {
  const value = Number(get(row, field));
  return Number.isFinite(value) ? value : undefined;
};

/**
 * The position the moved row takes between its new neighbours, when they
 * leave room for one: halfway between them, or a step beyond the only one.
 */
function slotBetween(
  previous: number | undefined,
  next: number | undefined,
): number | undefined {
  if (previous !== undefined && next !== undefined) {
    return previous < next ? (previous + next) / 2 : undefined;
  }
  if (previous !== undefined) return previous + POSITION_STEP;
  if (next !== undefined) return next - POSITION_STEP;
  return undefined;
}

/** The page's own positions in order, when every row has one of its own. */
function distinctPositions(
  rows: readonly ReorderRow[],
  field: string,
): number[] | undefined {
  const positions = new Set(
    rows
      .map((row) => positionOf(row, field))
      .filter((value) => value !== undefined),
  );
  if (positions.size !== rows.length) return undefined;
  return [...positions].sort((a, b) => a - b);
}

/**
 * The edits a move saves: the moved row alone when its neighbours leave
 * room for it, else the page renumbered from its lowest position — and only
 * the rows whose position changed. At an end of the page with rows `beyond`
 * it, whose positions are not known here, the page's rows share out the
 * positions they hold, so that the moved row stays on the page.
 */
export function reorderEdits(
  rows: readonly ReorderRow[],
  movedIndex: number,
  field: string,
  rowIdKey: string,
  beyond: RowsBeyondPage = { before: false, after: false },
): ReorderEdit[] {
  const idOf = (row: ReorderRow | undefined) => String(get(row, rowIdKey));
  const renumbered = (valueAt: (index: number) => number | undefined) =>
    rows.flatMap((row, index) => {
      const value = valueAt(index);
      return value === undefined || positionOf(row, field) === value
        ? []
        : [{ id: idOf(row), value }];
    });
  const isAtOpenEnd =
    (beyond.before && movedIndex === 0) ||
    (beyond.after && movedIndex === rows.length - 1);
  const shared = isAtOpenEnd ? distinctPositions(rows, field) : undefined;
  if (shared) return renumbered((index) => shared[index]);
  const slot = slotBetween(
    positionOf(rows[movedIndex - 1], field),
    positionOf(rows[movedIndex + 1], field),
  );
  if (slot !== undefined) {
    return [{ id: idOf(rows[movedIndex]), value: slot }];
  }
  const positions = rows
    .map((row) => positionOf(row, field))
    .filter((value): value is number => value !== undefined);
  const base = positions.length > 0 ? Math.min(...positions) : 0;
  return renumbered((index) => base + index * POSITION_STEP);
}
