import assert from "node:assert/strict";
import { test } from "node:test";
import { DashboardApiController } from "./dashboard";

const dashboard = new DashboardApiController();

/** Resolves when every case has run. */
export const settled =
  test("a short ranking starts the full one; fails when the limit cuts the products before they are ranked", () => {
    const ranked = (limit: string) =>
      dashboard
        .getTopProducts(
          limit,
          { preset: "this-month", comparison: "none" },
          undefined,
        )
        .items.map(({ title, value }) => ({ title, value }));
    assert.deepEqual(ranked("10"), ranked("25").slice(0, 10));
  });
