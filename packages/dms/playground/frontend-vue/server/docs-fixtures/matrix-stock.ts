import type { FixtureRow } from "./helio.ts";

/**
 * The rows of the Matrix example: the pairs of a shoe in each of three
 * stores, by size. The `$cells` of a row mark a size its store does not carry
 * and a count to restock. The save route keeps nothing, so every visitor
 * reads these rows again.
 */
export function matrixStockRows(): FixtureRow[] {
  return [
    { _id: "north", store: "North", s38: 4, s39: 9, s40: 2 },
    {
      _id: "harbour",
      store: "Harbour",
      s38: null,
      s39: 3,
      s40: 5,
      $cells: { s38: { readOnly: true } },
    },
    {
      _id: "station",
      store: "Station",
      s38: 6,
      s39: 1,
      s40: 0,
      $cells: { s39: { tone: "warning" }, s40: { tone: "warning" } },
    },
  ];
}
