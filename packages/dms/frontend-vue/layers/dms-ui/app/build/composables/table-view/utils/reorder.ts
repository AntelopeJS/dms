import { get } from "@nuxt/ui/runtime/utils/index.js";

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
 * The position of the row moved to `index`, read from the page alone: halfway
 * between its new neighbours, or a step beyond the only one.
 */
export function positionOnPage(
  rows: readonly ReorderRow[],
  index: number,
  field: string,
): number {
  const previous = positionOf(rows[index - 1], field);
  const next = positionOf(rows[index + 1], field);
  if (previous === undefined) return (next ?? 0) - POSITION_STEP;
  return next === undefined ? previous + POSITION_STEP : (previous + next) / 2;
}
