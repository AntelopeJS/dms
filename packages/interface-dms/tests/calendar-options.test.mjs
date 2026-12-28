import assert from "node:assert/strict";
import test from "node:test";
import {
  GetBlockType,
  ValidateBlockOptions,
} from "../dist/base/block-registry/index.js";
import { CalendarSchema } from "../dist/base/calendar.js";
import {
  REMOVED_OPTIONS,
  SPEC_OPTIONS,
  WRONG_VIEW_OPTIONS,
} from "./helpers/calendar-options.mjs";

/**
 * @param {unknown} options
 * @returns {string[]} The pointers of the issues the registry raises for `options`, none when it validates.
 */
function registryIssues(options) {
  const result = ValidateBlockOptions("Calendar", options);
  return result.valid ? [] : result.issues.map((issue) => issue.message);
}

await test("accepts every option of the contract (fails a schema that refuses an option the contract lists)", () => {
  const parsed = CalendarSchema.safeParse(SPEC_OPTIONS);
  assert.equal(
    parsed.success,
    true,
    parsed.success ? "" : JSON.stringify(parsed.error.issues),
  );
  assert.deepEqual(registryIssues(SPEC_OPTIONS), []);
});

await test("accepts `false` for the toolbar and the sidebar, and no options at all (fails a schema that wants an object or a key)", () => {
  assert.equal(
    CalendarSchema.safeParse({ toolbar: false, sidebar: false }).success,
    true,
  );
  assert.equal(CalendarSchema.safeParse({}).success, true);
});

for (const [removed, options] of Object.entries(REMOVED_OPTIONS)) {
  await test(`refuses ${removed} (fails a schema that ignores a key it does not know)`, () => {
    assert.equal(CalendarSchema.safeParse(options).success, false);
    assert.notDeepEqual(registryIssues(options), []);
  });
}

for (const { option, view } of WRONG_VIEW_OPTIONS) {
  await test(`refuses ${option} on a ${view.type} view (fails a schema that reads one bag of options for every view type)`, () => {
    assert.equal(CalendarSchema.safeParse({ views: [view] }).success, false);
  });
}

await test("refuses a view of an unknown type, and a view with no type (fails a union that falls back to the first member)", () => {
  assert.equal(
    CalendarSchema.safeParse({ views: [{ type: "decade" }] }).success,
    false,
  );
  assert.equal(
    CalendarSchema.safeParse({ views: [{ label: "Week" }] }).success,
    false,
  );
});

await test("refuses two quick filters on one field (fails a schema that lets them share a query parameter)", () => {
  const filter = { field: "categoryId", label: "Category", options: [] };
  assert.equal(
    CalendarSchema.safeParse({ quickFilters: [filter, filter] }).success,
    false,
  );
});

await test("refuses a quick filter that keeps the facet id (fails a schema that reads the old entry shape)", () => {
  assert.equal(
    CalendarSchema.safeParse({
      quickFilters: [{ id: "kind", field: "kind", label: "Kind", options: [] }],
    }).success,
    false,
  );
});

/** The label of each option holding a time of day, wherever the descriptor nests it. */
const TIME_LABELS = {
  start: "Starts at",
  end: "Ends at",
  dayStart: "Day starts at",
  dayEnd: "Day ends at",
};

await test("each time of day is labelled for what it is (fails when the options share one schema, whose last label they all take)", () => {
  const described = JSON.stringify(GetBlockType("Calendar").config);
  const found = new Set(
    [
      ...described.matchAll(
        /"(start|end|dayStart|dayEnd)":(\{"type":"string"[^{}]*"ui":\{"label":"[^"]*")/g,
      ),
    ].map(([, key, option]) => `${key}: ${option.split('"').at(-2)}`),
  );
  assert.deepEqual(
    [...found].sort(),
    Object.entries(TIME_LABELS)
      .map(([key, label]) => `${key}: ${label}`)
      .sort(),
  );
});
