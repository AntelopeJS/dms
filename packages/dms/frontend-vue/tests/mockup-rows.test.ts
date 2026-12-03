import { describe, expect, it } from "vitest";
import type { JsonObject } from "../layers/dms-ui/app/entries/utils/json";
import {
  cellText,
  pageRows,
} from "../layers/dms-ui/app/entries/utils/mockupRows";

/** `count` rows named `row 1` … `row <count>`, each with a number and a flag. */
function rowsOf(count: number): JsonObject[] {
  return Array.from({ length: count }, (_, at) => ({
    id: at + 1,
    name: `row ${at + 1}`,
    active: at % 2 === 0,
  }));
}

const ids = (page: ReturnType<typeof pageRows>) =>
  page.rows.map(({ row }) => row.id);

describe("the page of rows the data view shows", () => {
  it("slices the first, a middle and the last page from the rows in order, with their 1-based positions (fails when a page starts or ends one row off, or positions restart at 1 on every page)", () => {
    const rows = rowsOf(120);

    const first = pageRows(rows, { search: "", page: 1, size: 50 });
    expect(first).toMatchObject({
      total: 120,
      page: 1,
      pages: 3,
      from: 1,
      to: 50,
    });
    expect(ids(first)).toEqual(rows.slice(0, 50).map((row) => row.id));
    expect(first.rows[0]?.index).toBe(1);

    const middle = pageRows(rows, { search: "", page: 2, size: 50 });
    expect(middle).toMatchObject({ page: 2, from: 51, to: 100 });
    expect(middle.rows.map(({ index }) => index)).toEqual(
      Array.from({ length: 50 }, (_, at) => 51 + at),
    );

    const last = pageRows(rows, { search: "", page: 3, size: 50 });
    expect(last).toMatchObject({ page: 3, from: 101, to: 120 });
    expect(last.rows).toHaveLength(20);
    expect(last.rows.at(-1)).toEqual({ index: 120, row: rows[119] });
  });

  it("keeps the page within the pages there are, past the end and below the first (fails when a page past the end is empty, or page 0 or a negative page reads from before the first row)", () => {
    const rows = rowsOf(60);

    const past = pageRows(rows, { search: "", page: 9, size: 50 });
    expect(past).toMatchObject({ page: 2, from: 51, to: 60 });
    expect(past.rows).toHaveLength(10);

    for (const page of [0, -4, Number.NaN]) {
      expect(pageRows(rows, { search: "", page, size: 50 })).toMatchObject({
        page: 1,
        from: 1,
        to: 50,
      });
    }
  });

  it("matches the search on any cell's text, whatever its case, ignoring the spaces around it, and counts only the matching rows (fails when the search is case-sensitive, reads the keys, skips numbers or booleans, or totals every row)", () => {
    const rows: JsonObject[] = [
      { id: 1, name: "Durand SA", active: true },
      { id: 2, name: "Martin & Co", active: false },
      { id: 3, name: "durand et fils", active: false },
      { id: 4, name: "Other", active: false },
    ];

    expect(
      ids(pageRows(rows, { search: "  DURAND ", page: 1, size: 50 })),
    ).toEqual([1, 3]);
    expect(ids(pageRows(rows, { search: "4", page: 1, size: 50 }))).toEqual([
      4,
    ]);
    expect(ids(pageRows(rows, { search: "true", page: 1, size: 50 }))).toEqual([
      1,
    ]);
    expect(ids(pageRows(rows, { search: "name", page: 1, size: 50 }))).toEqual(
      [],
    );
    expect(
      pageRows(rows, { search: "durand", page: 1, size: 50 }),
    ).toMatchObject({ total: 2, pages: 1, from: 1, to: 2 });
  });

  it("numbers the matching rows from 1 in the filtered list and shrinks the pages to them (fails when an index is the row's place in the whole table, or a page past the filtered end stays empty)", () => {
    const rows = rowsOf(100);

    const found = pageRows(rows, { search: "row 9", page: 1, size: 5 });
    expect(found.total).toBe(11);
    expect(found.rows.map(({ index, row }) => [index, row.id])).toEqual([
      [1, 9],
      [2, 90],
      [3, 91],
      [4, 92],
      [5, 93],
    ]);

    const past = pageRows(rows, { search: "row 9", page: 20, size: 5 });
    expect(past).toMatchObject({ page: 3, pages: 3, from: 11, to: 11 });
    expect(past.rows).toEqual([{ index: 11, row: rows[98] }]);
  });

  it("answers one empty page with 0–0 for no rows and for a search nothing matches (fails when the pages are 0, or from and to read 1–0)", () => {
    for (const [rows, search] of [
      [[], ""],
      [rowsOf(3), "zzz"],
    ] as const) {
      expect(pageRows(rows, { search, page: 4, size: 50 })).toEqual({
        rows: [],
        total: 0,
        page: 1,
        pages: 1,
        from: 0,
        to: 0,
      });
    }
  });

  it("follows the size it is given, 25 rows a page making 3 pages of 60 rows (fails when the size is ignored for a fixed one, or a size of 0 or less divides by zero)", () => {
    const rows = rowsOf(60);

    expect(pageRows(rows, { search: "", page: 3, size: 25 })).toMatchObject({
      pages: 3,
      from: 51,
      to: 60,
    });
    expect(pageRows(rows, { search: "", page: 1, size: 100 })).toMatchObject({
      pages: 1,
      from: 1,
      to: 60,
    });
    expect(pageRows(rows, { search: "", page: 1, size: 0 }).rows).toHaveLength(
      1,
    );
  });
});

describe("the text of a cell", () => {
  it("is a string as it is and any other value as JSON writes it, an absent cell being empty (fails when an object reads [object Object], or null reads as an empty cell)", () => {
    expect(cellText("Durand")).toBe("Durand");
    expect(cellText(12.5)).toBe("12.5");
    expect(cellText(false)).toBe("false");
    expect(cellText(null)).toBe("null");
    expect(cellText({ a: [1] })).toBe('{"a":[1]}');
    expect(cellText(undefined)).toBe("");
  });
});
