import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isString } from "../../../../dms-core/app/utils/type-check";
import type { JsonObject } from "./json";

/** The page sizes the data view offers. */
export const ROWS_PAGE_SIZES = [25, 50, 100] as const;

/** The page size the data view opens on. */
export const ROWS_DEFAULT_SIZE = 50;

/** What the data view shows of a table's rows: the text it matches, the page it is on and how many rows a page holds. */
export interface RowsQuery {
  search: string;
  page: number;
  size: number;
}

/** A row of the filtered list, with its 1-based position in it. */
export interface IndexedRow {
  index: number;
  row: JsonObject;
}

/** One page of the filtered rows, and where it sits in them. */
export interface RowsPage {
  rows: IndexedRow[];
  /** How many rows match the search, over every page. */
  total: number;
  /** The page shown: the one asked for, kept within the pages there are. */
  page: number;
  /** How many pages the matching rows make, at least one. */
  pages: number;
  /** The 1-based position of the first row of the page, 0 with no row. */
  from: number;
  /** The 1-based position of the last row of the page, 0 with no row. */
  to: number;
}

/** The text a cell is matched and drawn as: a string as it is, anything else as JSON writes it. */
export function cellText(value: JsonValue | undefined): string {
  if (isString(value)) return value;
  return value === undefined ? "" : JSON.stringify(value);
}

function whole(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

/**
 * One page of `rows` that match `search`: a row matches when any of its cells
 * holds the trimmed search, whatever its case; an empty search keeps every
 * row. The page is kept within the pages the matching rows make, so a search
 * that shrinks them never leaves it past the end.
 */
export function pageRows(
  rows: readonly JsonObject[],
  { search, page, size }: RowsQuery,
): RowsPage {
  const needle = search.trim().toLowerCase();
  const matching = rows
    .filter(
      (row) =>
        needle === "" ||
        Object.values(row).some((cell) =>
          cellText(cell).toLowerCase().includes(needle),
        ),
    )
    .map((row, position): IndexedRow => ({ index: position + 1, row }));
  const perPage = Math.max(1, whole(size, 1));
  const total = matching.length;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const shown = Math.min(Math.max(1, whole(page, 1)), pages);
  const start = (shown - 1) * perPage;
  const slice = matching.slice(start, start + perPage);
  return {
    rows: slice,
    total,
    page: shown,
    pages,
    from: slice.length === 0 ? 0 : start + 1,
    to: slice.length === 0 ? 0 : start + slice.length,
  };
}
