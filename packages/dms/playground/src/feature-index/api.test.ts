import assert from "node:assert/strict";
import { test } from "node:test";
import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { PageMetadata } from "@antelopejs/interface-dms/page";
import { DYNAMIC_NAVIGATION_DETAIL_SLUG } from "../navigation/category";
import { PageTableViewCellDisplays } from "../table-view/cell-displays/page";
import { PageTableViewViews } from "../table-view/views/page";
import { FEATURE_INDEX_URL, PlaygroundFeatureIndexApiController } from "./api";
import { PLAYGROUND_FEATURES } from "./catalog";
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

const PILL_PAGES = new Map<string, ControllerClass>([
  ["/table-view/table-view-cell-displays", PageTableViewCellDisplays],
  ["/table-view/table-view-views", PageTableViewViews],
]);

/** The options an entry says its status pill shows. */
function pillOptions(api: string): string[] {
  const named = /StatusPillDisplay\(\{ ([\w, ]+) \}\)/.exec(api)?.[1];
  return named?.split(", ") ?? [];
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  ...CASES.map(({ filters, left }) =>
    test(`the Area filter ${filters.join(" and ")} is applied; fails when the route reads one is: filter only`, async () => {
      assert.deepEqual(await areasLeft(...filters), new Set(left));
    }),
  ),
  test("the entry of a slug with a route parameter opens a page that has one; fails on a link to the overview that only names it", () => {
    const entry = PLAYGROUND_FEATURES.find(({ api }) =>
      api.includes('urlSlug: "projects/:projectId"'),
    );
    assert.equal(entry?.slug, DYNAMIC_NAVIGATION_DETAIL_SLUG);
    assert.match(entry.demo, /\/projects\/[^/:]+$/);
  }),
  test("a status pill entry names options its page sets; fails on one that names an option of another page", () => {
    for (const { api, demo } of PLAYGROUND_FEATURES) {
      const page = PILL_PAGES.get(demo);
      if (!page) continue;
      const { components } = GetMetadata(page, PageMetadata);
      const blocks = JSON.stringify(
        Object.values(components).map((block) => block.serializeSync()),
      );
      for (const option of pillOptions(api))
        assert.ok(blocks.includes(`"${option}":`), `${demo} sets ${option}`);
    }
  }),
  test("gate-bypass tables and header customButtons are indexed under Table view and /quick-actions remains linked", () => {
    const tableFeatures = PLAYGROUND_FEATURES.filter(
      ({ area }) => area === FEATURE_AREAS.tableView,
    );
    assert.ok(
      tableFeatures.some(
        ({ api, demo }) =>
          api.includes("bypassTenantAccessGate") &&
          demo === "/table-view/table-view-gate-bypass",
      ),
    );
    assert.ok(
      tableFeatures.some(
        ({ api }) =>
          api.includes("customButtons") && api.includes('placement: "header"'),
      ),
    );
    assert.ok(
      PLAYGROUND_FEATURES.some(({ demo }) => demo === "/quick-actions"),
    );
  }),
]);
