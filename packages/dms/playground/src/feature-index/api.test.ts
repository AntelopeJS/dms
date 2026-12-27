import assert from "node:assert/strict";
import { test } from "node:test";
import { FEATURE_INDEX_URL, PlaygroundFeatureIndexApiController } from "./api";
import { FEATURE_AREAS } from "./types";

const index = new PlaygroundFeatureIndexApiController();
const ALL_AREAS = Object.values(FEATURE_AREAS);
const { form, calendar } = FEATURE_AREAS;

/** The areas left once the table sent these `filter_area` values. */
async function areasLeft(...filters: string[]): Promise<Set<string>> {
  const url = new URL(FEATURE_INDEX_URL, "http://playground.test");
  for (const filter of filters) url.searchParams.append("filter_area", filter);
  const { results, total } = await index.list({ url });
  assert.equal(total, results.length);
  return new Set(results.map(({ area }) => area));
}

const CASES = [
  {
    filters: [`is_not:${form}`],
    left: ALL_AREAS.filter((area) => area !== form),
  },
  { filters: ["contains:FORM"], left: [form] },
  {
    filters: ["not_contains:form"],
    left: ALL_AREAS.filter((area) => area !== form),
  },
  { filters: ["is_not_empty:"], left: ALL_AREAS },
  { filters: [`is:${form}`, `contains:${calendar}`], left: [] },
];

/** Resolves when every case has run. */
export const settled = Promise.all(
  CASES.map(({ filters, left }) =>
    test(`the Area filter ${filters.join(" and ")} is applied; fails when the route reads one is: filter only`, async () => {
      assert.deepEqual(await areasLeft(...filters), new Set(left));
    }),
  ),
);
