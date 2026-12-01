// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { warnedNode } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import type { MockupWarning } from "../layers/dms-ui/app/entries/utils/mockup";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const KPI_TYPE: MockupBlockType = {
  type: "KpiCard",
  componentName: "dms-kpi-card",
  meta: { name: "KPI card", group: "visualization" },
  config: {
    title: { type: "string", ui: { label: "Title", group: "content" } },
  },
  defaults: {},
};

const KPI = (id: string, title: string) => ({
  id,
  type: "KpiCard",
  options: { title },
});

function spec(): MockupSpecDocument {
  return {
    version: 1,
    pages: [
      { id: "orders", title: "Orders", tree: [KPI("revenue", "Revenue")] },
      {
        id: "customers",
        title: "Customers",
        tree: [KPI("count", "Count"), KPI("churn", "Churn")],
      },
    ],
  };
}

const DESCRIPTION: MockupWarning = {
  path: "/pages/1",
  message: 'page "customers" has no description',
  fix: 'add one sentence, { "op": "add", "path": "/pages/1/description", "value": "<what the page is for>" }',
};
const FIXTURE: MockupWarning = {
  path: "/pages/1/fixtures/churn",
  message:
    'fixture "churn" read by KpiCard at /pages/1/tree/1: value must be a number',
  fix: "rewrite the fixture at /pages/1/fixtures/churn as KpiCard reads it: { value, delta? }",
  block: "/pages/1/tree/1",
};

const STATE = mockupState({
  pages: [
    mockupPage({ options: {}, tree: [] }),
    mockupPage({
      id: "customers",
      title: "Customers",
      options: {},
      tree: [],
      paths: { "block-0": "/pages/1/tree/0", "block-1": "/pages/1/tree/1" },
    }),
  ],
  warnings: [DESCRIPTION, FIXTURE],
});
const CHURN_Y = 400;
const RECTS = [
  { path: "block-0", rect: { x: 0, y: 40, width: 400, height: 100 } },
  { path: "block-1", rect: { x: 0, y: CHURN_Y, width: 400, height: 100 } },
];

let viewer: MountedViewer;
const scrollTo = vi.fn<(options: ScrollToOptions) => void>();

const lastScroll = () => scrollTo.mock.lastCall?.[0];

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const items = () => [
  ...viewer.host.querySelectorAll<HTMLElement>(
    "[data-dms-mockup-warning-item]",
  ),
];

beforeEach(async () => {
  scrollTo.mockClear();
  HTMLElement.prototype.scrollTo = scrollTo;
  stubMockupRuntime({ spec: spec(), blocks: [KPI_TYPE] });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the warnings badge", () => {
  it("lists each warning with its fix (fails when the badge only counts them)", () => {
    expect(find("[data-dms-mockup-warning-count]")?.textContent).toContain("2");
    const texts = items().map((item) => item.textContent ?? "");
    expect(texts).toHaveLength(2);
    [DESCRIPTION, FIXTURE].forEach((warning, index) => {
      expect(texts[index]).toContain(warning.message);
      expect(texts[index]).toContain(warning.fix);
      expect(texts[index]).toContain(warning.block ?? warning.path);
    });
  });

  it("opens the page of the block a warning is about, selects the block and scrolls to it (fails when a warning leads nowhere, or to the fixture instead of its block)", async () => {
    items()[1]?.click();
    await flush();
    await viewer.say({ type: "layout", blocks: RECTS });

    expect(
      viewer.host.querySelector<HTMLInputElement>(
        "[data-dms-mockup-field=title] input",
      )?.value,
    ).toBe("Churn");
    expect(find("[data-dms-mockup-selection]")).not.toBeNull();
    expect(lastScroll()).toMatchObject({ behavior: "smooth" });
    expect(lastScroll()).not.toMatchObject({ top: 0 });
  });

  it("opens a page-level warning's page at its top with nothing selected (fails when the last selection stays)", async () => {
    items()[1]?.click();
    await flush();
    await viewer.say({ type: "layout", blocks: RECTS });
    items()[0]?.click();
    await flush();

    expect(find("[data-dms-mockup-selection]")).toBeNull();
    expect(lastScroll()).toMatchObject({ top: 0, behavior: "smooth" });
  });
});

describe("warnedNode", () => {
  it("names the block a pointer is inside, and the page alone above any block (fails when an option's pointer is taken as a node)", () => {
    expect(warnedNode("/pages/2/tree/1/children/0/options/to")).toEqual({
      page: 2,
      node: "/pages/2/tree/1/children/0",
    });
    expect(warnedNode("/pages/0")).toEqual({ page: 0 });
    expect(warnedNode("/pages/0/fixtures/rows")).toEqual({ page: 0 });
    expect(warnedNode("/pages/x/tree/0")).toBeUndefined();
    expect(warnedNode("/categories/0")).toBeUndefined();
  });
});
