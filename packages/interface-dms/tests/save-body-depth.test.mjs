import assert from "node:assert/strict";
import test from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { readCalendarSaveRequest } from "../dist/base/calendar-route.js";
import { readSaveRequest } from "../dist/base/matrix.js";

const BAD_REQUEST = 400;
const MAX_DEPTH = 64;
const OVERFLOWING_DEPTH = 20_000;

const cell = { rowId: "r1", columnId: "qty" };
const days = { from: "2026-12-07", to: "2026-12-13", view: "week" };

/** @param {unknown} value */
const matrixValue = (value) => ({
  changes: [{ ...cell, value, previous: null }],
});
/** @param {unknown} previous */
const matrixPrevious = (previous) => ({
  changes: [{ ...cell, value: null, previous }],
});
/** @param {unknown} note */
const calendarData = (note) => ({
  ...days,
  changes: [{ kind: "update", id: "a", patch: { data: { note } } }],
});

/** Lists nested `levels` deep. */
const nestedLists = (/** @type {number} */ levels) => {
  /** @type {unknown[]} */
  let list = [];
  for (let level = 1; level < levels; level += 1) list = [list];
  return list;
};

for (const { name, read, body, levelsAbove } of [
  {
    name: "a matrix's new value",
    read: readSaveRequest,
    body: matrixValue,
    levelsAbove: 3,
  },
  {
    name: "a matrix's previous value",
    read: readSaveRequest,
    body: matrixPrevious,
    levelsAbove: 3,
  },
  {
    name: "a calendar event's data",
    read: readCalendarSaveRequest,
    body: calendarData,
    levelsAbove: 5,
  },
]) {
  await test(`a save body nested more than 64 levels deep by ${name} is refused with a 400, and one of 64 is taken (fails a reader whose recursion overflows the stack, which answers 500)`, () => {
    /** @param {number} levels */
    const nested = (levels) => body(nestedLists(levels - levelsAbove));

    assert.ok(read(nested(MAX_DEPTH)));
    for (const levels of [MAX_DEPTH + 1, OVERFLOWING_DEPTH]) {
      assert.throws(
        () => read(nested(levels)),
        (error) => {
          assert.ok(IsHTTPResult(error), String(error));
          assert.equal(error.getStatus(), BAD_REQUEST);
          assert.deepEqual(JSON.parse(String(error.getBody())), {
            message: "$dms.refusals.body.too_deep",
            params: { maxDepth: MAX_DEPTH },
          });
          return true;
        },
      );
    }
  });
}
