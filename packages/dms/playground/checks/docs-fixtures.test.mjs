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
