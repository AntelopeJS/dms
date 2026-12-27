import assert from "node:assert/strict";
import { test } from "node:test";
import { readMatrixQuery } from "@antelopejs/interface-dms/base/matrix";
import { orders, ordersStore } from "./data";
import { listOrders } from "./query";

const totalOf = (query: string) =>
  listOrders(readMatrixQuery(new URLSearchParams(query))).total;

const dueDateRefusal = (value: string) =>
  ordersStore.refusal({
    rowId: "ord-1",
    columnId: "dueDate",
    value,
    previous: null,
  });

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("the status filter lists no order as empty and every order as not empty; fails on a route that ignores both modes", () => {
    assert.equal(totalOf("filter_status=is_empty:"), 0);
    assert.equal(totalOf("filter_status=is_not_empty:"), orders.length);
  }),
  test("a due date is an ISO day or instant; fails on a check that takes any text Date.parse reads, which sorts out of order", () => {
    assert.equal(dueDateRefusal("2026-01-31"), undefined);
    assert.equal(dueDateRefusal("2026-01-31T00:00:00.000Z"), undefined);
    for (const text of ["March 7, 2026", "2026", "1", ""]) {
      assert.equal(dueDateRefusal(text), "A due date is a date.", text);
    }
  }),
]);
