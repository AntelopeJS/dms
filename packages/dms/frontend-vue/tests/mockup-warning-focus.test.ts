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
      {
        id: "orders",
        title: "Orders",
        tree: [KPI("revenue", "Revenue"), KPI("margin", "Margin")],
      },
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
  title: 'Page "customers" has no description',
  hint: "Add a one-sentence description",
  fix: 'add one sentence, { "op": "add", "path": "/pages/1/description", "value": "<what the page is for>" }',
};
const FIXTURE: MockupWarning = {
  path: "/pages/1/fixtures/churn",
  message:
    'fixture "churn" read by KpiCard at /pages/1/tree/1: value must be a number',
  fix: "rewrite the fixture as { value, delta? }",
  title: "Fixture churn has the wrong shape for KpiCard",
  hint: "Rewrite the fixture",
  block: "/pages/1/tree/1",
};

const MARGIN: MockupWarning = {
  path: "/pages/0/tree/1/options/to",
  message: 'KpiCard does not know the key "to"',
  title: 'KpiCard does not know the key "to"',
  hint: "Remove the key",
  fix: 'remove the key, { "op": "remove", "path": "/pages/0/tree/1/options/to" }',
};

const STATE = mockupState({
  pages: [
    mockupPage({
      options: {},
      tree: [],
      paths: { "block-0": "/pages/0/tree/0", "block-1": "/pages/0/tree/1" },
    }),
    mockupPage({
      id: "customers",
      title: "Customers",
      options: {},
      tree: [],
      paths: { "block-0": "/pages/1/tree/0", "block-1": "/pages/1/tree/1" },
    }),
  ],
  warnings: [DESCRIPTION, FIXTURE, MARGIN],
});
const rects = (secondY: number) => [
  { path: "block-0", rect: { x: 0, y: 40, width: 400, height: 100 } },
  { path: "block-1", rect: { x: 0, y: secondY, width: 400, height: 100 } },
];
const RECTS = rects(400);

let viewer: MountedViewer;
const scrollTo = vi.fn<HTMLElement["scrollTo"]>();

const lastScroll = () => scrollTo.mock.lastCall?.[0];

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const rows = () => [
  ...viewer.host.querySelectorAll<HTMLElement>(
    '[data-dms-health-finding="spec-warning"]',
  ),
];
const items = () => [
  ...viewer.host.querySelectorAll<HTMLElement>(
    '[data-dms-mockup-problem="warning"]',
  ),
];

async function openHealth(): Promise<void> {
  find("[data-dms-mockup-health]")?.click();
  await flush();
  await flush();
}

async function goTo(index: number): Promise<void> {
  await openHealth();
  rows()[index]?.querySelector<HTMLElement>("[data-dms-health-go]")?.click();
  await flush();
}

let runtime: ReturnType<typeof stubMockupRuntime>;

async function mount(
  query: Record<string, string> = { name: "demo", page: "orders" },
) {
  scrollTo.mockClear();
  Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    value: scrollTo,
    configurable: true,
    writable: true,
  });
  runtime = stubMockupRuntime({ spec: spec(), blocks: [KPI_TYPE], query });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
}

const titleField = () =>
  viewer.host.querySelector<HTMLInputElement>(
    "[data-dms-mockup-field=title] input",
  );

afterEach(() => {
  viewer.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the warnings in Health", () => {
  beforeEach(() => mount());

  it("lists each warning with its fix, the block it is about and a Go to, and no other badge counts them (fails when Health drops the fix or the block, or a warnings badge shows beside it)", async () => {
    expect(find("[data-dms-mockup-health]")?.textContent).toContain("3");
    expect(find("[data-dms-mockup-warning-count]")).toBeNull();
    await openHealth();
    const texts = rows().map((row) => row.textContent ?? "");
    expect(texts).toHaveLength(3);
    [DESCRIPTION, FIXTURE, MARGIN].forEach((warning, index) => {
      expect(texts[index]).toContain(warning.message);
      expect(texts[index]).toContain(warning.fix);
      expect(texts[index]).toContain(warning.block ?? warning.path);
      expect(
        rows()[index]?.querySelector("[data-dms-health-go]"),
      ).not.toBeNull();
    });
  });

  it("opens the page of the block a warning is about, selects the block and scrolls to it (fails when a warning leads nowhere, or to the fixture instead of its block)", async () => {
    await goTo(1);
    await viewer.say({ type: "layout", blocks: RECTS });

    expect(titleField()?.value).toBe("Churn");
    expect(find("[data-dms-mockup-selection]")).not.toBeNull();
    expect(lastScroll()).toMatchObject({ behavior: "smooth" });
    expect(lastScroll()).not.toMatchObject({ top: 0 });
  });

  it("opens a page-level warning's page at its top with nothing selected (fails when the last selection stays)", async () => {
    await goTo(1);
    await viewer.say({ type: "layout", blocks: RECTS });
    await goTo(0);

    expect(find("[data-dms-mockup-selection]")).toBeNull();
    expect(lastScroll()).toMatchObject({ top: 0, behavior: "smooth" });
  });

  it("scrolls only once the page it opened reported its own layout (fails when it scrolls to the block that sat at that place on the page left behind)", async () => {
    await viewer.say({ type: "layout", blocks: rects(1500) });
    await goTo(1);

    expect(scrollTo).not.toHaveBeenCalled();

    await viewer.say({ type: "layout", blocks: RECTS });

    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

describe("the Problems group of the menu", () => {
  beforeEach(() => mount());

  it("heads each warning with the title the backend sent and shows where it is, as page › block, then its hint, whatever its message says (fails when a row is cut from the message or the fix, or names the pointer instead of the page and block)", () => {
    const rows = items().map((item) => [
      item.getAttribute("data-menu-item"),
      item.getAttribute("data-menu-description"),
    ]);

    expect(rows).toEqual([
      [
        'Page "customers" has no description',
        "Customers · Add a one-sentence description",
      ],
      [
        "Fixture churn has the wrong shape for KpiCard",
        "Customers › Churn · Rewrite the fixture",
      ],
      [
        'KpiCard does not know the key "to"',
        "Orders › Margin · Remove the key",
      ],
    ]);
  });

  it("opens the page of the block a warning is about and selects the block (fails when a row of the menu leads nowhere)", async () => {
    items()[1]?.click();
    await flush();
    await viewer.say({ type: "layout", blocks: RECTS });

    expect(titleField()?.value).toBe("Churn");
    expect(find("[data-dms-mockup-selection]")).not.toBeNull();
  });

  it("reopens a closed Inspector on a click, also when the block is the one already selected (fails when only a change of selection reopens it)", async () => {
    const inspector = () => find("[data-dms-mockup-inspector]");
    items()[1]?.click();
    await flush();
    await viewer.say({ type: "layout", blocks: RECTS });
    find('[data-dms-mockup-panel-close="right"]')?.click();
    await flush();
    expect(inspector()).toBeNull();

    items()[1]?.click();
    await flush();

    expect(inspector()).not.toBeNull();
  });
});

describe("the warnings in Health on the Overview", () => {
  beforeEach(() => mount({ name: "demo" }));

  it("opens the first page and selects its block (fails when the Overview counts as that page already open)", async () => {
    await goTo(2);
    await viewer.say({ type: "layout", blocks: RECTS });

    expect(runtime.route.query).toMatchObject({ page: "orders" });
    expect(titleField()?.value).toBe("Margin");
  });
});

describe("the Problems group on the Overview", () => {
  beforeEach(() => mount({ name: "demo" }));

  it("opens the first page and selects its block (fails when the Overview counts as that page already open)", async () => {
    items()[2]?.click();
    await flush();
    await viewer.say({ type: "layout", blocks: RECTS });

    expect(runtime.route.query).toMatchObject({ page: "orders" });
    expect(titleField()?.value).toBe("Margin");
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
