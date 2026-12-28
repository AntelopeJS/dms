import assert from "node:assert/strict";
import { test } from "node:test";
import { answerDocsFixture } from "../frontend-vue/server/docs-fixtures/answer.ts";

/**
 * @param {string} query
 * @returns {unknown}
 */
const postponed = (query) =>
  answerDocsFixture({
    method: "POST",
    path: "projects/postpone",
    query: new URLSearchParams(query),
  }).body;

await test("a bulk write counts every row the selection covers", () => {
  assert.deepEqual(postponed("allMatching=true"), { count: 32 });
  assert.deepEqual(postponed("allMatching=true&search=in"), { count: 19 });
  assert.deepEqual(postponed("ids=a&ids=b&ids=c&ids=d"), { count: 4 });
  assert.deepEqual(postponed("id=a"), { count: 1 });
});

await test("the Matrix stock lists its rows with the state of their cells, and a save keeps nothing", () => {
  const listed = answerDocsFixture({
    method: "GET",
    path: "matrix-stock",
    query: new URLSearchParams(),
  }).body;
  assert.equal(listed.total, 3);
  assert.deepEqual(listed.results[1].$cells, { s38: { readOnly: true } });
  const saved = answerDocsFixture({
    method: "POST",
    path: "matrix-stock/save",
    query: new URLSearchParams(),
    body: { changes: [] },
  });
  assert.equal(saved.status, 200);
  assert.equal(
    answerDocsFixture({
      method: "GET",
      path: "matrix-stock",
      query: new URLSearchParams(),
    }).body.results[0].s38,
    4,
  );
});

await test("the production chart ends on the day before it is read (fails when its days are set once, at start-up)", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2030, 0, 10, 12) });
  const { series } = answerDocsFixture({
    method: "GET",
    path: "production",
    query: new URLSearchParams(),
  }).body;
  assert.equal(series[0].data.at(-1).x, "2030-01-09T08:00:00.000Z");
});

/**
 * @param {string} filter
 * @returns {unknown}
 */
const eventCount = (filter) =>
  answerDocsFixture({
    method: "GET",
    path: "events",
    query: new URLSearchParams(filter),
  }).body.total;

await test("a filter names a whole value, or the whole day of a timestamp (fails when `is` matches any prefix)", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2030, 0, 10, 12) });
  assert.equal(eventCount("filter_site=is:CH-010"), 0);
  assert.equal(eventCount("filter_site=is_not:CH-010"), 120);
  assert.equal(eventCount("filter_site=is:CH-0101,CH-0108"), 8);
  assert.equal(eventCount("filter_at=is:2030-01-10"), 29);
});

await test("a text orders whole against a filter, and a timestamp by its day (fails when a text that starts with the filter counts as equal to it)", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2030, 0, 10, 12) });
  const sites = (/** @type {string} */ mode) =>
    eventCount(`filter_site=${mode}:CH-010`);
  const [above, atLeast] = [
    sites("greater_than"),
    sites("greater_than_or_equal_to"),
  ];
  assert.equal(above, atLeast);
  assert.equal(above, 120);
  assert.equal(sites("less_than_or_equal_to"), 0);
  assert.equal(eventCount("filter_at=greater_than:2030-01-10"), 0);
  assert.equal(eventCount("filter_at=greater_than_or_equal_to:2030-01-10"), 29);
});

await test("a read no fixture serves answers 404 (fails when it answers a count of its own, as a write does)", () => {
  assert.equal(
    answerDocsFixture({
      method: "GET",
      path: "projects/count/batch",
      query: new URLSearchParams({ query: "on-hold?filter_status=is:on_hold" }),
    }).status,
    404,
  );
});
