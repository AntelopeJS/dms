// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import {
  parsePreviewMessage,
  parsePreviewOutboundMessage,
  PREVIEW_CHANNEL,
  type PreviewHeaderAction,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  rendered,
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
    ],
  };
}

const HEADER_FIELDS = {
  icon: "i-ph-shopping-cart",
  description: "Everything customers bought",
  headerActions: [
    { label: "New order", icon: "i-ph-plus", color: "primary" as const },
    { label: "Export", variant: "outline" as const },
  ],
};

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function written(): Promise<MockupSpecDocument> {
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
  return runtime.file.spec;
}

function type(selector: string, value: string): Promise<void> {
  const field = find(selector);
  if (!(
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
  )) {
    throw new TypeError(`no field ${selector}`);
  }
  field.value = value;
  field.dispatchEvent(new Event("input"));
  return flush();
}

async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await flush();
}

beforeEach(async () => {
  runtime = stubMockupRuntime({ spec: spec() });
  viewer = await mountViewer();
  await viewer.publish(
    "state",
    mockupState({ pages: [mockupPage({ ...HEADER_FIELDS })] }),
  );
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the page header of a mockup page", () => {
  it("asks the preview to draw the spec page's title, icon, description and buttons (fails when the render carries no header)", () => {
    expect(rendered(viewer.posted).at(-1)?.header).toEqual({
      title: "Orders",
      icon: "i-ph-shopping-cart",
      description: "Everything customers bought",
      actions: [
        { label: "New order", icon: "i-ph-plus", color: "primary" },
        { label: "Export", variant: "outline" },
      ],
    });
  });

  it("still carries the title of a page that sets no other field", async () => {
    await viewer.publish("state", mockupState({ pages: [mockupPage()] }));
    expect(rendered(viewer.posted).at(-1)?.header).toEqual({ title: "Orders" });
  });

  it("is picked by a click on it, which leaves the page's own inspector open", async () => {
    await viewer.say({ type: "select", path: "block-0" });
    await viewer.say({
      type: "layout",
      blocks: [
        { path: "block-0", rect: { x: 0, y: 200, width: 400, height: 100 } },
      ],
    });
    expect(find("[data-dms-mockup-selection]")).not.toBeNull();
    expect(find("[data-dms-mockup-page-inspector]")).toBeNull();

    await viewer.say({ type: "select-page" });

    expect(find("[data-dms-mockup-selection]")).toBeNull();
    expect(find("[data-dms-mockup-page-inspector]")).not.toBeNull();
  });

  it("shows, read-only, the icon of the page an extending page is drawn with, the target's (fails when the inspector shows the spec page's empty icon, or lets an edit the drawing ignores through)", async () => {
    await viewer.publish(
      "state",
      mockupState({
        pages: [
          mockupPage({
            icon: "i-ph-storefront",
            place: { kind: "extension", target: "shop:orders", menu: "app" },
          }),
        ],
      }),
    );

    const field = find("[data-dms-mockup-page-icon]");
    if (!(field instanceof HTMLInputElement)) throw new TypeError("no icon");
    expect(field.value).toBe("i-ph-storefront");
    expect(field.disabled).toBe(true);
  });
});

describe("editing the header through the history", () => {
  beforeEach(async () => {
    await viewer.publish("state", mockupState({ pages: [mockupPage()] }));
  });

  it("writes the icon and the description to spec.json, and one undo takes a whole typing back (fails on an undo step per keystroke)", async () => {
    for (const value of ["i-ph-b", "i-ph-bo", "i-ph-books"]) {
      await type("[data-dms-mockup-page-icon]", value);
    }
    expect((await written()).pages[0]).toMatchObject({ icon: "i-ph-books" });

    await type("[data-dms-mockup-page-inspector] textarea", "All the shelves");
    expect((await written()).pages[0]).toMatchObject({
      icon: "i-ph-books",
      description: "All the shelves",
    });

    await click("[data-dms-canvas-undo]");
    expect((await written()).pages[0]).not.toHaveProperty("description");
    await click("[data-dms-canvas-undo]");
    expect((await written()).pages[0]).not.toHaveProperty("icon");
    await click("[data-dms-canvas-redo]");
    expect((await written()).pages[0]).toMatchObject({ icon: "i-ph-books" });
  });

  it("takes a field out of the spec when it is emptied, rather than writing an empty one", async () => {
    await type("[data-dms-mockup-page-icon]", "i-ph-books");
    await written();
    await type("[data-dms-mockup-page-icon]", "");
    expect((await written()).pages[0]).not.toHaveProperty("icon");
  });

  it("keeps a button's target and confirmation when its look is edited (fails when an edit drops what the inspector does not show)", async () => {
    const pressable = {
      label: "Close the day",
      target: { type: "page", url: "page:orders" },
      confirm: { title: "Close the day?" },
    } satisfies PreviewHeaderAction;
    const withButton = spec();
    for (const page of withButton.pages) page.headerActions = [pressable];
    runtime = stubMockupRuntime({ spec: withButton });
    viewer.unmount();
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({ pages: [mockupPage({ headerActions: [pressable] })] }),
    );
    await viewer.say({ type: "ready" });
    await viewer.say({ type: "select-page" });

    await type("[data-dms-mockup-header-action-label]", "Close today");
    expect((await written()).pages[0]?.headerActions).toEqual([
      { ...pressable, label: "Close today" },
    ]);
  });

  it("adds, edits and removes a header button, each an undoable step", async () => {
    await click("[data-dms-mockup-header-action-add]");
    expect((await written()).pages[0]?.headerActions).toEqual([
      { label: "dms.mockup.header_action_default_label" },
    ]);

    await type("[data-dms-mockup-header-action-label]", "New order");
    expect((await written()).pages[0]?.headerActions).toEqual([
      { label: "New order" },
    ]);

    await click("[data-dms-mockup-header-action-remove]");
    expect((await written()).pages[0]).not.toHaveProperty("headerActions");

    await click("[data-dms-canvas-undo]");
    expect((await written()).pages[0]?.headerActions).toEqual([
      { label: "New order" },
    ]);
  });
});

describe("editing a page open on a row", () => {
  it("keeps the row on screen and adds no entry to the browser's history (fails when an edit of the header opens the page again, on its sample row)", async () => {
    viewer.unmount();
    runtime = stubMockupRuntime({
      query: { page: "order", record: "b" },
      spec: {
        version: 1,
        pages: [
          { id: "orders", title: "Orders", tree: [] },
          {
            id: "order",
            title: "Order",
            parent: "orders",
            route: ":id",
            tree: [],
          },
        ],
      },
    });
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        pages: [
          mockupPage({ tree: [], paths: {} }),
          mockupPage({
            id: "order",
            title: "Order",
            parent: "orders",
            route: { param: "id", sample: "a" },
            tree: [],
            paths: {},
          }),
        ],
      }),
    );
    await viewer.say({ type: "ready" });

    await type("[data-dms-mockup-page-title]", "Order sheet");

    expect((await written()).pages[1]?.title).toBe("Order sheet");
    expect(rendered(viewer.posted).at(-1)?.params).toEqual({ id: "b" });
    expect(runtime.pushes).toEqual([]);
  });
});

describe("the preview protocol", () => {
  it("accepts a render with a header and refuses one whose button has a color or a variant no button takes", () => {
    const render = (actions: JsonValue) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        header: { title: "Orders", actions },
      });
    expect(
      render([{ label: "New", color: "primary", variant: "soft" }]),
    ).toBeDefined();
    expect(render([{ label: "New", color: "purple" }])).toBeUndefined();
    expect(render([{ label: "New", variant: "bold" }])).toBeUndefined();
    expect(render([{ icon: "i-ph-plus" }])).toBeUndefined();
  });

  it("accepts a button's page target and its confirmation, and refuses a render whose target or dialog is not one (fails when a malformed dialog reaches the header)", () => {
    const render = (actions: JsonValue) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        header: { title: "Orders", actions },
      });
    expect(
      render([
        {
          label: "Close the day",
          target: { type: "page", url: "/studio/shop?page=day" },
          confirm: {
            title: "Close {day}?",
            params: { day: "Monday", count: 3 },
            color: "warning",
            impact: [{ icon: "i-ph-receipt", label: "Sales", count: 12 }],
            blocked: false,
            confirmText: "{day}",
            confirmTextCaseInsensitive: true,
          },
        },
      ]),
    ).toBeDefined();
    const malformed: JsonValue[] = [
      { label: "Go", target: { type: "api", url: "/api/x" } },
      { label: "Go", target: { type: "page" } },
      { label: "Go", confirm: { from: "/api/x" } },
      { label: "Go", confirm: { title: "Sure?", color: "purple" } },
      { label: "Go", confirm: { title: "Sure?", impact: [{ icon: "i" }] } },
      { label: "Go", confirm: { title: "Sure?", params: { day: [] } } },
      { label: "Go", confirm: { title: "Sure?", blocked: "yes" } },
    ];
    for (const action of malformed) {
      expect(render([action]), JSON.stringify(action)).toBeUndefined();
    }
  });

  it("reads the page selection the preview reports", () => {
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "select-page",
      }),
    ).toEqual({ channel: PREVIEW_CHANNEL, type: "select-page" });
  });
});
