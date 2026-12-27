// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

function spec(): MockupSpecDocument {
  return {
    version: 1,
    pages: [
      {
        id: "orders",
        title: "Orders",
        tree: [
          { id: "revenue", type: "KpiCard", options: { title: "Revenue" } },
        ],
      },
      { id: "settings", title: "Settings", tree: [] },
    ],
  };
}

const STATE = mockupState({
  pages: [
    mockupPage({ description: "Everything customers bought" }),
    mockupPage({ id: "settings", title: "Settings", tree: [], paths: {} }),
  ],
});

const BLOCKS = [
  { path: "block-0", rect: { x: 0, y: 200, width: 400, height: 100 } },
];

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

/** What the viewer last told the preview about the header, and since when: false until it said so. */
function headerOutlined(): boolean {
  const told = viewer.posted.filter(
    (message) => message.type === "header-selected",
  );
  return told.at(-1)?.selected === true;
}

async function pickBlock(): Promise<void> {
  await viewer.say({ type: "select", path: "block-0" });
  await viewer.say({ type: "layout", blocks: BLOCKS });
}

function press(key: string, target: EventTarget = window): Promise<void> {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
  return flush();
}

async function type(selector: string, value: string): Promise<void> {
  const field = find(selector);
  if (!(field instanceof HTMLInputElement)) throw new TypeError(selector);
  field.value = value;
  field.dispatchEvent(new Event("input"));
  await flush();
}

beforeEach(async () => {
  runtime = stubMockupRuntime({ spec: spec() });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("selecting the page header of a mockup page", () => {
  it("outlines the header in the preview and shows the page's fields in the inspector once the preview reports a click on it (fails when a header click is read as a click on the empty page)", async () => {
    expect(headerOutlined()).toBe(false);

    await viewer.say({ type: "select-header" });

    expect(headerOutlined()).toBe(true);
    expect(find("[data-dms-mockup-inspector-title]")?.textContent?.trim()).toBe(
      "Orders",
    );
    expect(find("[data-dms-mockup-page-title]")).toBeInstanceOf(
      HTMLInputElement,
    );
    expect(find("[data-dms-mockup-page-icon]")).not.toBeNull();
    expect(find("[data-dms-mockup-page-description]")).not.toBeNull();
  });

  it("tells the preview the header is outlined again after each render, which a reloaded frame has lost (fails when the outline is posted on a change alone)", async () => {
    await viewer.say({ type: "select-header" });
    const before = viewer.posted.length;

    await viewer.publish("state", mockupState({ ...STATE, revision: 2 }));

    const since = viewer.posted.slice(before);
    expect(since.some((message) => message.type === "render")).toBe(true);
    expect(
      since.filter((message) => message.type === "header-selected").at(-1),
    ).toMatchObject({ selected: true });
  });

  it("stays selected while the page's fields are edited (fails when an edit of the page deselects it, as every edit of a block deselects)", async () => {
    await viewer.say({ type: "select-header" });

    await type("[data-dms-mockup-page-title]", "Purchases");
    await type("[data-dms-mockup-page-icon]", "i-ph-books");

    expect(headerOutlined()).toBe(true);
    expect(find("[data-dms-mockup-page-inspector]")).not.toBeNull();
  });

  it("keeps the page on the row it shows while its title is typed (fails when the edit opens the page again, on its sample row)", async () => {
    runtime.route.query = { page: "orders", record: "o-7" };
    await flush();
    await viewer.say({ type: "select-header" });
    await type("[data-dms-mockup-page-title]", "Purchases");

    expect(runtime.route.query).toEqual({ page: "orders", record: "o-7" });
    expect(runtime.pushes).toEqual([]);
  });

  it("is cleared by a click on the empty page, by a click on the canvas around it and by Escape, in the page or in a field of the inspector", async () => {
    const clears: Array<() => Promise<void>> = [
      () => viewer.say({ type: "select-page" }),
      async () => {
        find("[data-dms-mockup-canvas]")?.click();
        await flush();
      },
      () => press("Escape"),
      () => {
        const field = find("[data-dms-mockup-page-title]");
        if (!field) throw new Error("no title field");
        return press("Escape", field);
      },
    ];
    for (const clear of clears) {
      await viewer.say({ type: "select-header" });
      expect(headerOutlined()).toBe(true);

      await clear();

      expect(headerOutlined()).toBe(false);
    }
  });

  it("is left by a click on a block, and a deselect of the block does not bring it back (fails when the header flag outlives the block it gave way to)", async () => {
    await viewer.say({ type: "select-header" });

    await pickBlock();
    expect(headerOutlined()).toBe(false);
    expect(find("[data-dms-mockup-selection]")).not.toBeNull();

    await press("Escape");
    expect(find("[data-dms-mockup-selection]")).toBeNull();
    expect(headerOutlined()).toBe(false);
  });

  it("deselects the block it replaces (fails when both the header and a block stay selected)", async () => {
    await pickBlock();
    expect(find("[data-dms-mockup-selection]")).not.toBeNull();
    expect(find("[data-dms-mockup-inspector-fields]")).not.toBeNull();

    await viewer.say({ type: "select-header" });

    expect(headerOutlined()).toBe(true);
    expect(find("[data-dms-mockup-selection]")).toBeNull();
    expect(find("[data-dms-mockup-inspector-fields]")).toBeNull();
    expect(find("[data-dms-mockup-page-inspector]")).not.toBeNull();
  });

  it("ends with a change of page, and is not back when the page is opened again (fails when the selection follows the viewer to another page)", async () => {
    await viewer.say({ type: "select-header" });

    await viewer.say({ type: "navigate", id: "settings" });
    expect(headerOutlined()).toBe(false);

    await viewer.say({ type: "navigate", id: "orders" });
    expect(headerOutlined()).toBe(false);
  });
});

describe("the preview messages of the page header", () => {
  it("reads the header click the preview reports, and the outline the viewer asks for, and refuses an outline that is not a boolean", () => {
    expect(
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "header-selected",
        selected: true,
      }),
    ).toEqual({
      channel: PREVIEW_CHANNEL,
      type: "header-selected",
      selected: true,
    });
    expect(
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "header-selected",
        selected: "yes",
      }),
    ).toBeUndefined();
  });
});
