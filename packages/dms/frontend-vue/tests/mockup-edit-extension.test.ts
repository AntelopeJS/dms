// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  annotation,
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const KPI: MockupBlockType = {
  type: "KpiCard",
  componentName: "dms-kpi-card",
  meta: { name: "KPI card", group: "visualization" },
  config: {
    title: { type: "string", ui: { label: "Title", group: "content" } },
  },
  defaults: {},
};

const TABLE: MockupBlockType = {
  type: "TableView",
  componentName: "dms-table-view",
  meta: { name: "Table", group: "data" },
  config: {},
  defaults: {},
};
const SECOND_ROWS = { rows: [{ _id: "s1", name: "Second" }] };

const TARGET = "settings.workspace.members";

function spec(): MockupSpecDocument {
  return {
    version: 1,
    pages: [
      {
        id: "a",
        title: "Lead",
        extends: TARGET,
        tree: [{ id: "lead-kpi", type: "KpiCard", options: { title: "Lead" } }],
      },
      {
        id: "b",
        title: "Second",
        extends: TARGET,
        tree: [
          { id: "second-kpi", type: "KpiCard", options: { title: "Second" } },
          { id: "zone", type: "sketch", options: { html: "<div>Zone</div>" } },
        ],
        fixtures: { "table-view-data": SECOND_ROWS },
      },
    ],
  };
}

/** The target drawn once: the lead's block, the placeholder, the second page's block. */
const STATE = mockupState({
  pages: [
    mockupPage({
      id: "a",
      title: "Lead",
      place: { kind: "extension", target: TARGET, menu: "settings" },
      options: {},
      tree: [],
      paths: {
        "block-0": "/pages/0/tree/0",
        "block-2": "/pages/1/tree/0",
        "block-3": "/pages/1/tree/1",
      },
    }),
  ],
});
const RECTS = [
  { path: "block-0", rect: { x: 0, y: 40, width: 400, height: 100 } },
  { path: "block-2", rect: { x: 0, y: 260, width: 400, height: 100 } },
];

let runtime: MockupRuntime;
let viewer: MountedViewer;

beforeEach(async () => {
  runtime = stubMockupRuntime({
    spec: spec(),
    blocks: [KPI, TABLE],
    query: { page: "a" },
  });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("edit mode on a page that merges several extensions", () => {
  it("keeps the inspector on a block of a page that does not lead the target after an edit (fails when a selection outside the lead's spec index is dropped)", async () => {
    await viewer.say({ type: "select", path: "block-2" });
    await viewer.say({ type: "layout", blocks: RECTS });
    const field = () =>
      viewer.host.querySelector<HTMLInputElement>(
        "[data-dms-mockup-field=title] input",
      );
    const input = field();
    if (!input) throw new Error("no title field");
    expect(input.value).toBe("Second");
    input.value = "Renamed";
    input.dispatchEvent(new Event("input"));
    await new Promise((resolve) =>
      setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
    );
    await flush();
    expect(runtime.file.spec.pages[1]?.tree[0]?.options?.title).toBe("Renamed");
    expect(field()?.value).toBe("Renamed");
  });

  it("gives a table that replaces a zone of the second page rows of its own (fails when its fixture key is only free on the page that leads, so it shows the rows of the second page's other table)", async () => {
    await viewer.say({ type: "select", path: "block-3" });
    viewer.host
      .querySelector<HTMLElement>("[data-dms-mockup-replace]")
      ?.click();
    await flush();
    viewer.host
      .querySelector<HTMLElement>(
        '[role="dialog"] [data-dms-mockup-block-type=TableView]',
      )
      ?.click();
    await new Promise((resolve) =>
      setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
    );
    await flush();

    const [, second] = runtime.file.spec.pages;
    expect(second?.tree[1]?.type).toBe("TableView");
    expect(JSON.stringify(second?.tree[1]?.options)).toContain(
      '"fixture:table-view-data-2"',
    );
    expect(second?.fixtures).toMatchObject({ "table-view-data": SECOND_ROWS });
    expect(second?.fixtures).toHaveProperty("table-view-data-2");
  });
});

describe("the notes on a page that merges several extensions", () => {
  const NOTE = annotation({ id: "a1", page: "b", path: "/pages/1/tree/0" });

  it("draws the pin of a note on a block of a page that does not lead the target, and opens its card (fails when a note is looked for under the lead's id alone)", async () => {
    await viewer.publish("annotations", { annotations: [NOTE] });
    await viewer.say({ type: "layout", blocks: RECTS });

    const pin = viewer.host.querySelector<HTMLElement>(
      "[data-dms-mockup-pin=a1]",
    );
    expect(pin && { left: pin.style.left, top: pin.style.top }).toEqual({
      left: "200px",
      top: "310px",
    });

    pin?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup"));
    await flush();
    expect(
      viewer.host.querySelector("[data-dms-mockup-pin-card=a1]"),
    ).not.toBeNull();
  });

  it("pins a comment under the page its block belongs to, dropped or dragged there (fails when it is sent under the lead's id, whose page lacks the block and which the backend refuses)", async () => {
    await viewer.publish("annotations", {
      annotations: [
        annotation({ id: "a2", page: "a", path: "/pages/0/tree/0" }),
      ],
    });
    await viewer.say({ type: "resize", height: 600 });
    await viewer.say({ type: "layout", blocks: RECTS });
    const find = (selector: string) =>
      viewer.host.querySelector<HTMLElement>(selector);
    const at = (type: string, x: number, y: number) =>
      new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });

    find("[data-dms-mockup-pin=a2]")?.dispatchEvent(at("pointerdown", 1, 1));
    window.dispatchEvent(at("pointermove", 100, 300));
    window.dispatchEvent(at("pointerup", 100, 300));
    await flush();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
    await flush();
    find("[data-dms-mockup-pin-capture]")?.dispatchEvent(at("click", 10, 300));
    await flush();
    const area = viewer.host.querySelector("textarea");
    if (!area) throw new Error("no draft is open");
    area.value = "Bolder";
    area.dispatchEvent(new Event("input"));
    await flush();
    find("[data-dms-mockup-pin-save]")?.click();
    await flush();

    const sent = runtime.authFetch.mock.calls.flatMap(([url, init]) =>
      url.includes("/annotations") && init?.method ? [init.body] : [],
    );
    const place = { page: "b", path: "/pages/1/tree/0" };
    expect(sent).toMatchObject([{ place }, place]);
  });
});
