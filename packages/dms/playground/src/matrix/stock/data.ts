import type {
  MatrixCells,
  MatrixCellState,
  MatrixRow,
} from "@antelopejs/interface-dms/base/matrix-types";
import { z } from "zod";
import { MATRIX_API } from "../category";
import {
  type CellColumn,
  cellColumn,
  readOnlyColumn,
  rowsStore,
} from "../columns";

export const STOCK_API = `${MATRIX_API}/stock`;

export const SIZES = [36, 37, 38, 39, 40, 41, 42, 43, 44];
/** A count under this is tinted as low. */
const LOW_STOCK = 3;

const STORES = [
  "Brussels Centre",
  "Ghent Market",
  "Antwerp Harbour",
  "Liege Station",
  "Namur Esplanade",
  "Bruges Canal",
  "Leuven Campus",
  "Mechelen Square",
];
const STORE_STEP = 3;
const STOCK_STEP = 7;
const SIZE_STEP = 3;
const STOCK_RANGE = 9;
const CARRIED_RANGE = 5;

/** The column id of a size. */
export const sizeColumn = (size: number): string => `size${size}`;

/** A store and its count of each size, `null` for a size it does not carry. */
interface StockRow {
  id: string;
  store: string;
  counts: (number | null)[];
}

function seedStock(storeIndex: number): StockRow {
  return {
    id: `store-${storeIndex + 1}`,
    store: STORES[storeIndex],
    counts: SIZES.map((_, sizeIndex) =>
      (storeIndex * STORE_STEP + sizeIndex) % CARRIED_RANGE === 0
        ? null
        : (storeIndex * STOCK_STEP + sizeIndex * SIZE_STEP) % STOCK_RANGE,
    ),
  };
}

/** The stock, in memory: a reload shows what was saved, a restart puts the seed back. */
const stock = STORES.map((_, index) => seedStock(index));

function cellState(count: number | null): MatrixCellState | undefined {
  if (count === null) return { readOnly: true };
  return count < LOW_STOCK ? { tone: "warning" } : undefined;
}

function cellsOf(row: StockRow): MatrixCells {
  return Object.fromEntries(
    row.counts.flatMap((count, index): [string, MatrixCellState][] => {
      const state = cellState(count);
      return state ? [[sizeColumn(SIZES[index]), state]] : [];
    }),
  );
}

/** A store as the grid lists it: its counts, a size it does not carry read-only, a low count tinted. */
function serve(row: StockRow): MatrixRow {
  return {
    id: row.id,
    store: row.store,
    ...Object.fromEntries(
      SIZES.map((size, index) => [sizeColumn(size), row.counts[index]]),
    ),
    $cells: cellsOf(row),
  };
}

export const listStock = (): MatrixRow[] => stock.map(serve);

const CountSchema = z
  .number("A stock is a whole number.")
  .int("A stock is a whole number.")
  .min(0, "A stock cannot be negative.");

const sizeColumns = SIZES.map((size, index): [string, CellColumn<StockRow>] => [
  sizeColumn(size),
  cellColumn(CountSchema, {
    get: (row: StockRow) => row.counts[index],
    set: (row, count) => {
      row.counts[index] = count;
    },
    locked: (row) =>
      row.counts[index] === null
        ? "This store does not carry this size."
        : undefined,
  }),
]);

/** The cells of the stock, as the save route reads, checks and writes them. */
export const stockStore = rowsStore(
  stock,
  {
    store: readOnlyColumn((row: StockRow) => row.store),
    ...Object.fromEntries(sizeColumns),
  },
  (rowIds) => stock.filter((row) => rowIds.includes(row.id)).map(serve),
);
