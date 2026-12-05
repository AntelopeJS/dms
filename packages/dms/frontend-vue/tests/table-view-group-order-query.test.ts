import { describe, expect, it } from "vitest";
import { buildTableQuery } from "../layers/dms-ui/app/entries/composables/table-view/utils/tableQuery";
import { sourceRouteQuery } from "../layers/dms-ui/app/entries/composables/table-view/useTableRows";

const query = (groupOrder?: unknown[]) =>
  buildTableQuery({
    pagination: { pageIndex: 0, pageSize: 10 },
    sorting: [],
    columnFilters: [],
    groupOrder,
  });

describe("grouped order in the list query", () => {
  it("sends the values as JSON (fails when the route is never told the order)", () => {
    expect(query(["draft", "sent", 2, true]).groupOrder).toBe(
      '["draft","sent",2,true]',
    );
  });

  it("sends no order when none is asked", () => {
    expect(query()).not.toHaveProperty("groupOrder");
  });

  it("reaches a source route that sorts, and only one (fails when the order is dropped with the unknown keys)", () => {
    const sent = { sortKey: "status", groupOrder: '["draft"]' };
    const capabilities = { search: false, filter: false, paginate: true };
    expect(sourceRouteQuery(sent, { ...capabilities, sort: true })).toEqual(
      sent,
    );
    expect(sourceRouteQuery(sent, { ...capabilities, sort: false })).toEqual(
      {},
    );
  });
});
