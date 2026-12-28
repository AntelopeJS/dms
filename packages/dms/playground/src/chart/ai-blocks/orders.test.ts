import assert from "node:assert/strict";
import { test } from "node:test";
import { GetDataSource } from "@antelopejs/interface-dms/base/data-sources";
import { FIGURES_ROUTE } from "./page";
import "./figures";
import { demoOrders } from "./orders";

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("the seeded orders come through the three channels; fails when one of them gets none", () => {
    assert.deepEqual(
      new Set(demoOrders().map(({ channel }) => channel)),
      new Set(["Direct", "Marketplace", "Partner"]),
    );
  }),
  test("the source of the POST route says POST; fails when a block that reads it from the catalog sends a GET", () => {
    const { path, method } = GetDataSource("playground.ai-posted") ?? {};
    assert.deepEqual(
      { path, method },
      { path: `${FIGURES_ROUTE}/posted`, method: "POST" },
    );
  }),
]);
