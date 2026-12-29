import { describe, expect, it } from "vitest";
import { buildTableQuery } from "../layers/dms-ui/app/entries/composables/table-view/utils/tableQuery";
import { bulkSelectionQuery } from "../layers/dms-ui/app/entries/composables/actions/bulkSelection";
import type { TableFilter } from "../layers/dms-ui/app/entries/components/table/TableRoot";

const filter = (
  accessorKey: TableFilter["accessorKey"],
  mode: TableFilter["mode"],
  value: TableFilter["value"],
): TableFilter => ({ accessorKey, mode, value });

const query = (hidden: TableFilter[], column: TableFilter[]) =>
  buildTableQuery({
    pagination: { pageIndex: 0, pageSize: 10 },
    sorting: [],
    columnFilters: column,
    hiddenFilters: hidden,
  });

describe("tab and view filters on one column", () => {
  it("sends both, the tab's first", () => {
    expect(
      query(
        [filter("status", "is_not", "paid")],
        [filter("status", "is", "sent")],
      ).filter_status,
    ).toEqual(["is_not:paid", "is:sent"]);
  });

  it("sends every filter of the page and the open tab (fails when the last one on a column wins)", () => {
    const page = filter("status", "is", "open");
    const tab = filter("status", "is", "paid");
    const column = filter("status", "is_not", "late");
    expect(query([page, tab], []).filter_status).toEqual([
      "is:open",
      "is:paid",
    ]);
    expect(query([page, tab], [column, page]).filter_status).toEqual([
      "is:open",
      "is:paid",
      "is_not:late",
    ]);
  });

  it("runs a bulk action on the rows that pass them all (fails when they are joined into one value)", () => {
    const matching = query(
      [filter("status", "is", "open"), filter("status", "is", "paid")],
      [],
    );
    const selection = bulkSelectionQuery({
      matching: { ...matching },
      count: 2,
    });
    expect(selection).toMatchObject({ filter_status: ["is:open", "is:paid"] });
  });

  it("sends a filter once when both are equal", () => {
    expect(
      query([filter("status", "is", "sent")], [filter("status", "is", "sent")])
        .filter_status,
    ).toBe("is:sent");
  });

  it("keeps filters on other columns as they are", () => {
    const result = query(
      [filter("status", "is", "open")],
      [filter("owner", "is", "u1")],
    );
    expect(result.filter_status).toBe("is:open");
    expect(result.filter_owner).toBe("is:u1");
  });
});

describe("a filter on a column that holds a range of dates, or several", () => {
  it("sends both ends of a picked range (fails when the range is sent as [object Object])", () => {
    const range = { start: "2026-01-10", end: "2026-01-20" };
    expect(query([], [filter("stay", "is", range)]).filter_stay).toBe(
      "is:2026-01-10,2026-01-20",
    );
  });

  it("sends every day picked", () => {
    const days = ["2026-01-10", "2026-01-30"];
    expect(query([], [filter("visits", "is", days)]).filter_visits).toBe(
      "is:2026-01-10,2026-01-30",
    );
  });

  it("waits for the end of a range whose start alone is picked (fails when it sends the missing end)", () => {
    const start = { start: "2026-01-10", end: undefined };
    expect(query([], [filter("stay", "is", start)])).not.toHaveProperty(
      "filter_stay",
    );
  });
});
