// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type {
  MockupSpecDocument,
  MockupSpecNode,
} from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { installApiErrorRuntime } from "./helpers/api-error-runtime";
import { defined } from "./helpers/defined";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const CONVERT_URL = "/api/mockup-components";
const ROW_HEIGHT = 100;
const TABLE: MockupBlockType = {
  type: "Table",
  componentName: "dms-table",
  meta: { name: "Table", group: "data" },
  config: {},
  defaults: {},
};
const NEW: MockupSpecNode = { id: "new", type: "KpiCard" };
const REVENUE: MockupSpecNode = { id: "revenue", type: "KpiCard" };
const CLUB: MockupSpecNode = {
  id: "club",
  type: "sketch",
  options: { html: "<div>Gold</div>" },
};
const PROMO: MockupSpecNode = {
  id: "promo",
  type: "sketch",
  options: { html: "<div>-10%</div>" },
};
const CONVERTED: MockupSpecNode = {
  ...CLUB,
  options: {
    html: "<div>Gold</div>",
    component: { name: "club-card", sketch: "a".repeat(64) },
  },
};

const spec = (...tree: MockupSpecNode[]): MockupSpecDocument => ({
  version: 1,
  pages: [{ id: "orders", title: "Orders", tree: structuredClone(tree) }],
});

let runtime: MockupRuntime;
let viewer: MountedViewer;
let answer: PromiseWithResolvers<object>;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const layer = (index: number) =>
  defined(find(`[data-dms-mockup-layer="/pages/0/tree/${index}"]`));

async function click(selector: string): Promise<void> {
  defined(find(selector)).click();
  await flush();
}

/** Has the stream send the state `spec.json` compiles to, and the preview draw it. */
async function drawn(): Promise<void> {
  const tree = runtime.file.spec.pages[0]?.tree ?? [];
  await viewer.publish(
    "state",
    mockupState({
      revision: runtime.file.version,
      pages: [
        mockupPage({
          options: {},
          tree: [],
          paths: Object.fromEntries(
            tree.map((_node, at): [string, string] => [
              `block-${at}`,
              `/pages/0/tree/${at}`,
            ]),
          ),
        }),
      ],
    }),
  );
  await viewer.say({
    type: "layout",
    blocks: tree.map((_node, at) => ({
      path: `block-${at}`,
      rect: { x: 0, y: at * ROW_HEIGHT, width: 400, height: 90 },
    })),
  });
}

async function theAIWrites(...tree: MockupSpecNode[]): Promise<void> {
  runtime.file.spec = spec(...tree);
  runtime.file.version += 1;
  await drawn();
}

async function written(): Promise<MockupSpecNode[]> {
  await flush();
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
  return runtime.file.spec.pages[0]?.tree ?? [];
}

beforeEach(async () => {
  answer = Promise.withResolvers();
  runtime = stubMockupRuntime({
    spec: spec(REVENUE, CLUB, PROMO),
    blocks: [TABLE],
  });
  installApiErrorRuntime();
  runtime.intercept((url) =>
    url === CONVERT_URL ? answer.promise : undefined,
  );
  viewer = await mountViewer();
  await drawn();
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const ids = (tree: MockupSpecNode[]) => tree.map((node) => node.id);

function pointer(type: string, clientY: number): MouseEvent {
  return new MouseEvent(type, { bubbles: true, clientX: 20, clientY });
}

async function dragLayerOver(index: number): Promise<void> {
  const row = layer(index);
  vi.spyOn(row, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 200, ROW_HEIGHT),
  );
  row.dispatchEvent(pointer("dragover", ROW_HEIGHT - 5));
  await flush();
}

describe("a drag while the AI adds a block above", () => {
  it("moves the block dragged on the page (fails when the drop moves the block that took its place)", async () => {
    await viewer.say({ type: "select", path: "block-0" });
    defined(find("[data-dms-mockup-drag-handle]")).dispatchEvent(
      pointer("dragstart", 0),
    );
    await theAIWrites(NEW, REVENUE, CLUB, PROMO);
    defined(find("[data-dms-mockup-drop-zone]")).dispatchEvent(
      pointer("drop", 4 * ROW_HEIGHT),
    );

    expect(ids(await written())).toEqual(["new", "club", "promo", "revenue"]);
  });

  it("moves the row dragged in the Layers tab (fails when the drop moves the block that took its place)", async () => {
    await click("[data-dms-mockup-panel-tab=layers]");
    layer(0).dispatchEvent(pointer("dragstart", 0));
    await theAIWrites(NEW, REVENUE, CLUB, PROMO);
    await dragLayerOver(3);
    layer(3).dispatchEvent(pointer("drop", 0));

    expect(ids(await written())).toEqual(["new", "club", "promo", "revenue"]);
  });

  it("moves no row to a place read before the change (fails when the drop lands beside the block that took the target's place)", async () => {
    await click("[data-dms-mockup-panel-tab=layers]");
    layer(0).dispatchEvent(pointer("dragstart", 0));
    await flush();
    await dragLayerOver(2);
    await theAIWrites(NEW, REVENUE, CLUB, PROMO);
    layer(2).dispatchEvent(pointer("drop", 0));

    expect(ids(await written())).toEqual(["new", "revenue", "club", "promo"]);
  });
});

describe("Replace while the AI adds a block above", () => {
  it("replaces the block its dialog was opened on (fails when the pick replaces the block that took its place)", async () => {
    await viewer.say({ type: "select", path: "block-1" });
    await click("[data-dms-mockup-replace]");
    await theAIWrites(NEW, REVENUE, CLUB, PROMO);
    await click('[role="dialog"] [data-dms-mockup-block-type=Table]');

    expect((await written()).map((node) => node.type)).toEqual([
      "KpiCard",
      "KpiCard",
      "Table",
      "sketch",
    ]);
  });

  it("shows the grab hand on the blocks of the Add tab, which drag, and not on those of its dialog, which do not", async () => {
    const block = (scope: string) =>
      defined(find(`${scope} [data-dms-mockup-block-type=Table]`));
    expect(block("").className).toContain("cursor-grab");

    await viewer.say({ type: "select", path: "block-1" });
    await click("[data-dms-mockup-replace]");

    expect(block('[role="dialog"]').className).not.toContain("cursor-grab");
  });
});

async function convertClub(): Promise<void> {
  await viewer.say({ type: "select", path: "block-1" });
  await click("[data-dms-mockup-convert-open]");
  const name = find("[data-dms-mockup-convert-name]");
  if (!(name instanceof HTMLInputElement)) throw new Error("no name input");
  name.value = "club-card";
  name.dispatchEvent(new Event("input"));
  await flush();
}

const submit = () => click("[data-dms-mockup-convert-submit]");

describe("Convert to reusable component while the spec changes", () => {
  it("sends the section its dialog was opened on, under the name typed (fails when it sends the block that took its place, or the name is lost)", async () => {
    await convertClub();
    await theAIWrites(NEW, REVENUE, CLUB, PROMO);
    await submit();

    const sent = runtime.authFetch.mock.calls.find(
      ([url, init]) => url === CONVERT_URL && init?.method === "POST",
    );
    expect(sent?.[1]?.body).toEqual({ component: "club-card", node: CLUB });
  });

  it("puts the component where the section is once the server answers (fails when it overwrites the block that took its place)", async () => {
    await convertClub();
    await submit();
    await theAIWrites(NEW, REVENUE, CLUB, PROMO);
    answer.resolve({ node: CONVERTED });

    expect(await written()).toEqual([NEW, REVENUE, CONVERTED, PROMO]);
  });

  it("follows the section through the developer's own edits once the dialog is closed (fails when only a change from outside is followed)", async () => {
    await convertClub();
    await submit();
    await click("[data-dms-mockup-convert] button");
    await viewer.say({ type: "select", path: "block-0" });
    await click("[data-dms-mockup-remove]");
    answer.resolve({ node: CONVERTED });

    expect(await written()).toEqual([CONVERTED, PROMO]);
  });

  it("changes nothing when the section is gone (fails when the component overwrites the block after it)", async () => {
    await convertClub();
    await submit();
    await theAIWrites(REVENUE, PROMO);
    answer.resolve({ node: CONVERTED });

    expect(await written()).toEqual([REVENUE, PROMO]);
  });
});
