import assert from "node:assert/strict";
import { test } from "node:test";
import { readMatrixQuery } from "@antelopejs/interface-dms/base/matrix";
import { orders } from "./data";
import { listOrders } from "./query";

const totalOf = (query: string) =>
  listOrders(readMatrixQuery(new URLSearchParams(query))).total;

/** Resolves when the case has run. */
export const settled =
  test("the status filter lists no order as empty and every order as not empty; fails on a route that ignores both modes", () => {
    assert.equal(totalOf("filter_status=is_empty:"), 0);
    assert.equal(totalOf("filter_status=is_not_empty:"), orders.length);
  });
