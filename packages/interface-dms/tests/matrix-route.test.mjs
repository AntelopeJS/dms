import assert from "node:assert/strict";
import test from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { StringType } from "../dist/base/data-types/default/numbers.js";
import {
  isMatrixConflict,
  Matrix,
  readMatrixQuery,
  readSaveRequest,
} from "../dist/base/matrix.js";

const BAD_REQUEST = 400;

/** @param {Record<string, string> | string} query */
const read = (query) => readMatrixQuery(new URLSearchParams(query));

/**
 * @param {() => unknown} attempt
 * @returns {{ getStatus(): number, getBody(): string }}
 */
function refusal(attempt) {
  try {
    attempt();
  } catch (error) {
    if (IsHTTPResult(error)) return error;
    throw error;
  }
  throw new Error("The input was accepted");
}

/**
 * @param {() => unknown} attempt
 * @param {string} key
 * @param {unknown} params
 */
function assertRefused(attempt, key, params) {
  const error = refusal(attempt);
  assert.equal(error.getStatus(), BAD_REQUEST);
  assert.deepEqual(JSON.parse(error.getBody()), {
    message: `$dms.refusals.matrix.${key}`,
    ...(params && { params }),
  });
}

const change = { rowId: "r1", columnId: "qty", value: 3, previous: 2 };

await test("reads every part of the list query a grid sends (fails a reader that drops the sort direction, the offset or a filter)", () => {
  const query = read(
    "search=%20ann%20&sortKey=amount&sortDirection=desc&offset=40&limit=20&filter_status=is%3Apaid",
  );

  assert.deepEqual(query, {
    search: "ann",
    sort: { field: "amount", desc: true },
    filters: [{ column: "status", mode: "is", value: "paid" }],
    page: { offset: 40, limit: 20 },
  });
});

await test("reads an empty query as no search, no sort, no filter and no page (fails a reader that invents a default page or sort)", () => {
  assert.deepEqual(read({}), { filters: [] });
  assert.deepEqual(read({ search: "   " }), { filters: [] });
});

await test("reads an ascending sort when only the key is sent, and ignores a direction without a key (fails a reader that refuses or defaults the sort wrongly)", () => {
  assert.deepEqual(read({ sortKey: "amount" }).sort, {
    field: "amount",
    desc: false,
  });
  assert.equal(read({ sortDirection: "sideways" }).sort, undefined);
});

await test("starts a page at offset 0 when only the limit is sent, and sends no page without a limit (fails a reader that needs both or reads a page from the offset alone)", () => {
  assert.deepEqual(read({ limit: "10" }).page, { offset: 0, limit: 10 });
  assert.equal(read({ offset: "10" }).page, undefined);
});

await test("reads one filter per key sent, so a tab and a column filter on one column both stay (fails a reader that keeps the last value of a repeated key)", () => {
  const { filters } = read("filter_status=is:paid&filter_status=is_not:late");

  assert.deepEqual(filters, [
    { column: "status", mode: "is", value: "paid" },
    { column: "status", mode: "is_not", value: "late" },
  ]);
});

await test("keeps every colon after the first in a filter value (fails a reader that splits the value on each colon)", () => {
  assert.deepEqual(read({ filter_note: "contains:a:b" }).filters, [
    { column: "note", mode: "contains", value: "a:b" },
  ]);
  assert.deepEqual(read({ filter_note: "is_empty:" }).filters, [
    { column: "note", mode: "is_empty", value: "" },
  ]);
});

await test("ignores a key the list does not name (fails a reader that refuses showArchived, groupOrder or liveHeldAt)", () => {
  assert.deepEqual(
    read({
      showArchived: "true",
      groupOrder: "[]",
      liveHeldAt: "x",
      filtered: "y",
    }),
    { filters: [] },
  );
});

await test("reads the count query of a tab, offset 0 and limit 1, and a page past the footer's size (fails a reader that caps or refuses the dashboard's own requests)", () => {
  assert.deepEqual(read({ offset: "0", limit: "1" }).page, {
    offset: 0,
    limit: 1,
  });
  assert.deepEqual(read({ offset: "0", limit: "200" }).page, {
    offset: 0,
    limit: 200,
  });
});

await test("refuses a filter with no colon or no column, naming it (fails a reader that reads it as a mode-less filter)", () => {
  assertRefused(() => read({ filter_status: "paid" }), "filter_invalid", {
    name: "filter_status",
    text: "paid",
  });
  assertRefused(() => read({ filter_: "is:paid" }), "filter_invalid", {
    name: "filter_",
    text: "is:paid",
  });
});

await test("refuses an offset or a limit that is not a whole number, and a limit of 0 (fails a reader that lets Number() turn them into 0 or NaN)", () => {
  for (const [name, text] of [
    ["offset", "-1"],
    ["offset", "1.5"],
    ["offset", "abc"],
    ["limit", "0"],
    ["limit", ""],
    ["limit", "1e3"],
  ])
    assertRefused(() => read({ [name]: text }), "page_invalid", { name, text });
});

await test("refuses a sort direction other than asc or desc (fails a reader that treats anything but desc as ascending)", () => {
  assertRefused(
    () => read({ sortKey: "amount", sortDirection: "up" }),
    "sort_direction_invalid",
    { text: "up" },
  );
});

await test("accepts a valid save request and returns it as sent (fails a reader that drops overwrite, force or conflicts)", () => {
  const request = {
    changes: [{ ...change, previous: null }],
    force: true,
    overwrite: true,
    conflicts: "detect",
  };

  assert.deepEqual(readSaveRequest(request), request);
});

await test("refuses a body that is no save request with not_a_save_request (fails a reader that accepts a missing changes list, a change without its cell, a function value or an unknown conflicts mode)", () => {
  for (const body of [
    {},
    null,
    { changes: [{ rowId: "r1", value: 3, previous: 2 }] },
    { changes: [{ ...change, value: () => 3 }] },
    { changes: [change], conflicts: "merge" },
  ])
    assertRefused(() => readSaveRequest(body), "not_a_save_request", undefined);
});

await test("refuses a change of a column the grid does not let the user edit, naming it, and takes the editable one (fails a reader that never looks at the grid's columns)", () => {
  const grid = Matrix({
    fetchUrl: "/api/stock",
    columns: {
      store: { name: "Store", type: new StringType(), editable: false },
      qty: { name: "Quantity", type: new StringType() },
    },
  });

  assert.deepEqual(readSaveRequest({ changes: [change] }, grid), {
    changes: [change],
  });
  for (const column of ["store", "undeclared", "constructor"])
    assertRefused(
      () =>
        readSaveRequest(
          { changes: [change, { ...change, columnId: column }] },
          grid,
        ),
      "column_not_editable",
      { column },
    );
});

await test("is a conflict when detecting and the stored value moved (fails a check that ignores the stored value)", () => {
  assert.equal(
    isMatrixConflict({ changes: [change], conflicts: "detect" }, change, 5),
    true,
  );
});

await test("is no conflict when the stored value is still the previous one (fails a check that always reports a conflict under detect)", () => {
  assert.equal(
    isMatrixConflict({ changes: [change], conflicts: "detect" }, change, 2),
    false,
  );
});

await test("is no conflict when the user chose overwrite (fails a check that ignores overwrite)", () => {
  assert.equal(
    isMatrixConflict(
      { changes: [change], conflicts: "detect", overwrite: true },
      change,
      5,
    ),
    false,
  );
});

await test("is still a conflict when only force is set, as force answers the confirm question and not a conflict (fails #450's conflictOf, which read force as overwrite)", () => {
  assert.equal(
    isMatrixConflict(
      { changes: [change], conflicts: "detect", force: true },
      change,
      5,
    ),
    true,
  );
});

await test("is no conflict without the detect mode (fails a check that compares values under overwrite)", () => {
  assert.equal(isMatrixConflict({ changes: [change] }, change, 5), false);
  assert.equal(
    isMatrixConflict({ changes: [change], conflicts: "overwrite" }, change, 5),
    false,
  );
});

await test("compares values as JSON, so key order alone is no conflict and a changed nested value is (fails a check using === or the order of keys)", () => {
  const request = { changes: [change], conflicts: "detect" };
  const previous = { a: 1, b: { c: [1, { d: 2 }], e: null } };
  const moved = { change: { ...change, previous } };

  assert.equal(
    isMatrixConflict(request, moved.change, {
      b: { e: null, c: [1, { d: 2 }] },
      a: 1,
    }),
    false,
  );
  assert.equal(
    isMatrixConflict(request, moved.change, {
      a: 1,
      b: { c: [1, { d: 3 }], e: null },
    }),
    true,
  );
  assert.equal(isMatrixConflict(request, moved.change, { a: 1 }), true);
  assert.equal(
    isMatrixConflict(request, { ...change, previous: [1, 2] }, [2, 1]),
    true,
  );
  assert.equal(
    isMatrixConflict(request, { ...change, previous: null }, 0),
    true,
  );
});
