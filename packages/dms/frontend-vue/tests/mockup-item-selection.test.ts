// @vitest-environment jsdom
/**
 * The editor's page view picks one item of a list block (a StatGroup cell, a
 * KeyValueList row) when the preview reports a click inside it: the inspector
 * offers that item's fields only and rewrites the block's list option with the
 * one item changed, the overlay outlines the item, and Escape or a click on
 * the block's own chrome steps back to the block.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import type { JsonObject } from "../layers/dms-ui/app/entries/utils/json";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const STAT_GROUP: MockupBlockType = {
  type: "StatGroup",
  componentName: "dms-stat-group-block",
  meta: { name: "Stat group", group: "content" },
  config: {
    items: {
      type: "array",
      optional: true,
      ui: { label: "Cells", group: "content" },
      items: {
        type: "object",
        properties: {
          id: {
            type: "string",
            optional: true,
            ui: { label: "Key", advanced: true },
          },
          icon: {
            type: "string",
            optional: true,
            ui: { label: "Icon", widget: "icon" },
          },
          tone: {
            type: "string",
            enum: ["neutral", "primary", "muted"],
            optional: true,
            ui: { label: "Tone", widget: "select" },
          },
          eyebrow: { type: "union", ui: { label: "Label", widget: "text" } },
          value: { type: "union", ui: { label: "Value", widget: "text" } },
          detail: {
            type: "union",
            optional: true,
            ui: { label: "Detail", widget: "text" },
          },
          to: {
            type: "string",
            optional: true,
            ui: { label: "Link", widget: "url" },
          },
        },
      },
    },
    label: {
      type: "string",
      optional: true,
      ui: { label: "Accessible name", group: "content" },
    },
    layout: {
      type: "string",
      enum: ["joined", "cards"],
      optional: true,
      ui: { label: "Layout", widget: "segmented", group: "appearance" },
    },
  },
  defaults: { layout: "joined" },
};

const KEY_VALUE_LIST: MockupBlockType = {
  type: "KeyValueList",
  componentName: "dms-key-value-list-block",
  meta: { name: "Key-value list", group: "content" },
  config: {
    items: {
      type: "array",
      optional: true,
      ui: { label: "Rows", group: "content" },
      items: {
        type: "object",
        properties: {
          label: { type: "union", ui: { label: "Label", widget: "text" } },
          value: {
            type: "union",
            optional: true,
            ui: { label: "Value", widget: "text" },
          },
          copy: {
            type: "boolean",
            optional: true,
            ui: { label: "Copy button", widget: "switch" },
          },
        },
      },
    },
    title: {
      type: "string",
      optional: true,
      ui: { label: "Title", group: "content" },
    },
  },
  defaults: {},
};

const CELLS: JsonObject[] = [
  { eyebrow: "Members", value: 8, detail: "2 pending", to: "/members" },
  {
    icon: "i-ph-warning",
    eyebrow: "Overdue",
    value: { key: "saas.overdue" },
  },
  { eyebrow: "Plan", value: "Pro" },
];

function spec(): MockupSpecDocument {
  return {
    version: 1,
    pages: [
      {
        id: "orders",
        title: "Orders",
        tree: [
          {
            id: "stats",
            type: "StatGroup",
            options: {
              layout: "joined",
              label: "Health",
              items: structuredClone(CELLS),
            },
          },
          {
            id: "facts",
            type: "KeyValueList",
            options: {
              title: "Facts",
              items: [
                { label: "Region", value: "eu-west" },
                { label: "Seats", value: 4, copy: true },
              ],
            },
          },
          {
            id: "linked",
            type: "StatGroup",
            options: { items: "fixture:cells" },
          },
        ],
      },
    ],
  };
}

const STATE = mockupState({
  pages: [
    mockupPage({
      options: {},
      tree: [],
      paths: {
        "block-0": "/pages/0/tree/0",
        "block-1": "/pages/0/tree/1",
        "block-2": "/pages/0/tree/2",
      },
    }),
  ],
});

const BLOCK_RECTS = [
  { path: "block-0", rect: { x: 0, y: 40, width: 400, height: 100 } },
  { path: "block-1", rect: { x: 0, y: 160, width: 400, height: 100 } },
  { path: "block-2", rect: { x: 0, y: 280, width: 400, height: 100 } },
];
const CELL = { x: 140, y: 40, width: 130, height: 100 };
const ITEM_RECTS = [
  { path: "block-0", option: "items", index: 0, rect: { ...CELL, x: 0 } },
  { path: "block-0", option: "items", index: 1, rect: CELL },
  { path: "block-0", option: "items", index: 2, rect: { ...CELL, x: 280 } },
  {
    path: "block-1",
    option: "items",
    index: 1,
    rect: { x: 0, y: 200, width: 400, height: 40 },
  },
];

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const fieldKeys = () =>
  [...viewer.host.querySelectorAll("[data-dms-mockup-field]")].map((field) =>
    field.getAttribute("data-dms-mockup-field"),
  );
const boxOf = (selector: string) => {
  const style = find(selector)?.style;
  return style && [style.left, style.top, style.width, style.height];
};
const outline = () => boxOf("[data-dms-mockup-selection]");
const itemOutline = () => boxOf("[data-dms-mockup-item-selection]");

async function pick(
  path: string,
  item?: { option: string; index: number },
): Promise<void> {
  await viewer.say({ type: "select", path, ...(item && { item }) });
  await viewer.say({ type: "layout", blocks: BLOCK_RECTS, items: ITEM_RECTS });
}

async function written(): Promise<MockupSpecDocument> {
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
  return runtime.file.spec;
}

function type(selector: string, values: string[]): void {
  const field = find(selector);
  if (!(field instanceof HTMLInputElement)) throw new Error(`no ${selector}`);
  for (const value of values) {
    field.value = value;
    field.dispatchEvent(new Event("input"));
  }
}

function press(key: string): Promise<void> {
  window.dispatchEvent(new KeyboardEvent("keydown", { key }));
  return flush();
}

beforeEach(async () => {
  runtime = stubMockupRuntime({
    spec: spec(),
    blocks: [STAT_GROUP, KEY_VALUE_LIST],
  });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("picking an item of a list block", () => {
  it("offers the item's own fields in place of the block's, headed by the item (fails when the inspector keeps the block's tabs and fields)", async () => {
    await pick("block-0", { option: "items", index: 0 });

    expect(fieldKeys()).toEqual(["icon", "tone", "eyebrow", "value", "detail"]);
    expect(find("[data-dms-mockup-inspector-tab]")).toBeNull();
    expect(
      find("[data-dms-mockup-inspector]")?.textContent?.includes("Cells #1"),
    ).toBe(true);
  });

  it("leaves out the fields no control edits, and the value of the item that holds a composed text (fails when a composed text is shown as an empty text box that writes over it)", async () => {
    await pick("block-0", { option: "items", index: 1 });

    expect(fieldKeys()).toEqual(["icon", "tone", "eyebrow", "detail"]);
  });

  it("rewrites the block's list with that one field of that one item changed, one undo step for the whole typing (fails when the other items or fields are touched, or the list is replaced by the item)", async () => {
    await pick("block-0", { option: "items", index: 0 });
    type("[data-dms-mockup-field=eyebrow] input", ["T", "Te", "Team"]);

    const after = await written();
    const [stats, ...others] = after.pages[0]?.tree ?? [];
    expect(stats?.options).toEqual({
      layout: "joined",
      label: "Health",
      items: [{ ...CELLS[0], eyebrow: "Team" }, ...CELLS.slice(1)],
    });
    expect(others).toEqual(spec().pages[0]?.tree.slice(1));

    find("[data-dms-canvas-undo]")?.click();
    expect(await written()).toEqual(spec());
  });

  it("removes a field the user empties from its item only", async () => {
    await pick("block-0", { option: "items", index: 0 });
    type("[data-dms-mockup-field=detail] input", [""]);

    const items = (await written()).pages[0]?.tree[0]?.options?.items;
    expect(items).toEqual([
      { eyebrow: "Members", value: 8, to: "/members" },
      ...CELLS.slice(1),
    ]);
  });

  it("works for another list block through the same catalog shape, with no code of its own (fails when the item fields are read from a StatGroup-specific option)", async () => {
    await pick("block-1", { option: "items", index: 1 });

    expect(fieldKeys()).toEqual(["label", "value", "copy"]);
    type("[data-dms-mockup-field=label] input", ["Places"]);
    const items = (await written()).pages[0]?.tree[1]?.options?.items;
    expect(items).toEqual([
      { label: "Region", value: "eu-west" },
      { label: "Places", value: 4, copy: true },
    ]);
  });

  it("selects the block alone when its option holds no list of items the editor can address, also when the block is selected already (fails when the inspector shows an empty item, or the outline goes with the item that is not there)", async () => {
    await pick("block-2");
    await pick("block-2", { option: "items", index: 0 });

    expect(find("[data-dms-mockup-inspector-tab]")).not.toBeNull();
    expect(fieldKeys()).toEqual(["label"]);
    expect(outline()).toEqual(["0px", "280px", "400px", "100px"]);
  });
});

describe("the overlay of a picked item", () => {
  it("outlines the item, keeps the block's dashed outline and its toolbar on the block's box, named after the block (fails when the item hides the block's toolbar, or the toolbar sits on the item)", async () => {
    await pick("block-0");
    expect(outline()).toEqual(["0px", "40px", "400px", "100px"]);
    expect(itemOutline()).toBeUndefined();
    expect(find("[data-dms-mockup-selection]")?.className).not.toContain(
      "outline-dashed",
    );

    await pick("block-0", { option: "items", index: 1 });

    expect(itemOutline()).toEqual(["140px", "40px", "130px", "100px"]);
    expect(outline()).toEqual(["0px", "40px", "400px", "100px"]);
    expect(find("[data-dms-mockup-selection]")?.className).toContain(
      "outline-dashed",
    );
    const toolbar = find("[data-dms-mockup-toolbar]");
    expect(toolbar?.style.left).toBe("0px");
    expect(toolbar?.textContent).toContain("StatGroup");
    expect(find("[data-dms-mockup-drag-handle]")).not.toBeNull();
    expect(find("[data-dms-mockup-remove]")?.getAttribute("aria-label")).toBe(
      "dms.mockup.remove_block",
    );
  });

  it("removes the whole block from the toolbar while one of its items is picked (fails when the toolbar acts on the item)", async () => {
    await pick("block-0", { option: "items", index: 1 });

    find("[data-dms-mockup-remove]")?.click();

    expect((await written()).pages[0]?.tree.map((node) => node.id)).toEqual([
      "facts",
      "linked",
    ]);
  });
});

describe("stepping back from a picked item", () => {
  it("selects the block on a click on its own chrome, the block's boxes back (fails when the item stays picked)", async () => {
    await pick("block-0", { option: "items", index: 1 });
    await pick("block-0");

    expect(find("[data-dms-mockup-inspector-tab]")).not.toBeNull();
    expect(outline()).toEqual(["0px", "40px", "400px", "100px"]);
    expect(itemOutline()).toBeUndefined();
    expect(find("[data-dms-mockup-toolbar]")).not.toBeNull();
  });

  it("leaves the item on the first Escape, the block selected, and the block on the second (fails when one Escape drops both)", async () => {
    await pick("block-0", { option: "items", index: 1 });

    await press("Escape");
    expect(find("[data-dms-mockup-inspector-tab]")).not.toBeNull();
    expect(outline()).toEqual(["0px", "40px", "400px", "100px"]);
    expect(itemOutline()).toBeUndefined();

    await press("Escape");
    expect(find("[data-dms-mockup-selection]")).toBeNull();
  });

  it("reopens a closed Inspector on the Escape that leaves the item, onto the block's own tabs (fails when Escape leaves the Inspector closed)", async () => {
    await pick("block-0", { option: "items", index: 1 });
    find('[data-dms-mockup-panel-close="right"]')?.click();
    await flush();
    expect(find("[data-dms-mockup-inspector]")).toBeNull();

    await press("Escape");

    expect(find("[data-dms-mockup-inspector-tab]")).not.toBeNull();
    expect(outline()).toEqual(["0px", "40px", "400px", "100px"]);
    expect(itemOutline()).toBeUndefined();
  });

  it("drops the item with the block when another block is picked (fails when the item stays in the next block's inspector)", async () => {
    await pick("block-0", { option: "items", index: 1 });
    await pick("block-1");

    expect(find("[data-dms-mockup-inspector-tab]")).not.toBeNull();
    expect(fieldKeys()).toEqual(["title"]);
  });

  it("takes the block's own selection when a text of another block is double-clicked, though that block holds an item at the same place (fails when the item of the first block stays picked in the second)", async () => {
    await pick("block-0", { option: "items", index: 1 });

    await viewer.say({
      type: "open",
      path: "block-1",
      text: {
        value: "Facts",
        rect: { x: 0, y: 160, width: 50, height: 20 },
        font: {
          family: "Geist",
          size: "14px",
          weight: "600",
          lineHeight: "20px",
          letterSpacing: "normal",
          color: "rgb(0, 0, 0)",
          align: "start",
        },
      },
    });

    expect(find("[data-dms-mockup-inspector-tab]")).not.toBeNull();
    expect(fieldKeys()).toEqual(["title"]);
  });

  it("drops the item when the spec changes under it and its block no longer holds it (fails when the inspector goes on editing an item that is gone)", async () => {
    await pick("block-0", { option: "items", index: 2 });
    const changed = spec();
    const group = changed.pages[0]?.tree[0];
    if (!group?.options) throw new Error("no group");
    group.options.items = CELLS.slice(0, 2);
    runtime.file.spec = changed;
    runtime.file.version += 1;

    await viewer.publish("state", {
      ...STATE,
      revision: runtime.file.version,
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await flush();
    await viewer.say({
      type: "layout",
      blocks: BLOCK_RECTS,
      items: ITEM_RECTS.filter((box) => box.index !== 2),
    });

    expect(find("[data-dms-mockup-inspector-tab]")).not.toBeNull();
    expect(fieldKeys()).toEqual(["label"]);
    expect(outline()).toEqual(["0px", "40px", "400px", "100px"]);
    expect(itemOutline()).toBeUndefined();
  });

  it("selects the block on a click of its row in the Layers panel (fails when the row of the block whose item is picked leaves the item picked)", async () => {
    await pick("block-0", { option: "items", index: 1 });

    find("[data-dms-mockup-panel-tab=layers]")?.click();
    await flush();
    find('[data-dms-mockup-layer="/pages/0/tree/0"]')?.click();
    await flush();

    expect(find("[data-dms-mockup-inspector-tab]")).not.toBeNull();
    expect(fieldKeys()).toEqual(["label"]);
  });

  it("keeps the block's own keys away from an item: Delete does not remove the block while one of its items is picked (fails when the outline shows an item and Delete deletes the whole block)", async () => {
    await pick("block-0", { option: "items", index: 1 });

    await press("Delete");

    expect((await written()).pages[0]?.tree).toHaveLength(3);
  });
});
