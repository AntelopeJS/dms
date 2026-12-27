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
