import assert from "node:assert/strict";
import { test } from "node:test";
import type { RequestLogEntry } from "../sources/request-log";
import { filterEntries } from "./api";

const ALL = filterEntries(new URLSearchParams());

function assertKeeps(
  query: string,
  passes: (entry: RequestLogEntry) => boolean,
): void {
  assert.deepEqual(
    filterEntries(new URLSearchParams(query)),
    ALL.filter(passes),
    query,
  );
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("a tab and a filter on the same column both apply; fails on a route that reads the first of the two", () => {
    assertKeeps(
      "filter_status=greater_than_or_equal_to:400&filter_status=is:200",
      () => false,
    );
    assertKeeps(
      "filter_status=greater_than_or_equal_to:400&filter_status=is:500",
      ({ status }) => status === 500,
    );
  }),
  test("each filter mode of the status and method columns keeps its rows; fails on a mode the menu offers and the route ignores", () => {
    assertKeeps("filter_status=is:200", ({ status }) => status === 200);
    assertKeeps("filter_status=is_not:200", ({ status }) => status !== 200);
    assertKeeps("filter_status=greater_than:404", ({ status }) => status > 404);
    assertKeeps(
      "filter_status=greater_than_or_equal_to:404",
      ({ status }) => status >= 404,
    );
    assertKeeps("filter_status=less_than:204", ({ status }) => status < 204);
    assertKeeps(
      "filter_status=less_than_or_equal_to:204",
      ({ status }) => status <= 204,
    );
    assertKeeps("filter_status=is_empty:", () => false);
    assertKeeps("filter_status=is_empty", () => false);
    assertKeeps("filter_status=is_not_empty:", () => true);
    assertKeeps("filter_method=is_not:GET", ({ method }) => method !== "GET");
    assertKeeps("filter_method=is_empty:", () => false);
  }),
]);
