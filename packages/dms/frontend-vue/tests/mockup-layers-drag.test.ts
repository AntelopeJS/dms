// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  flush,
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
  config: {},
  defaults: {},
};
const GRID: MockupBlockType = {
  type: "Grid",
  componentName: "dms-grid",
  meta: { name: "Grid", group: "layout" },
  config: {},
  defaults: {},
  container: true,
};

const ALPHA = "/pages/0/tree/0";
const BETA = "/pages/0/tree/1";
const GAMMA = "/pages/0/tree/2";
const GRID_AT = "/pages/0/tree/3";
const ROW_HEIGHT = 100;

function spec(): MockupSpecDocument {
  return {
    version: 1,
    pages: [
      {
        id: "orders",
        title: "Orders",
        tree: [
          { id: "alpha", type: "KpiCard" },
          { id: "beta", type: "KpiCard" },
          { id: "gamma", type: "KpiCard" },
          { id: "grid", type: "Grid", children: [] },
        ],
      },
    ],
  };
}

let runtime: MockupRuntime;
let viewer: MountedViewer;

const row = (pointer: string) =>
  viewer.host.querySelector<HTMLElement>(
    `[data-dms-mockup-layer="${pointer}"]`,
  );
const treeIds = () =>
  runtime.file.spec.pages[0]?.tree.map((node) => node.id) ?? [];

function dragEvent(type: string, clientY = 0): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clientY", { value: clientY });
  return event;
}

/** Fires a drag event on the row at `pointer`, the cursor `fraction` of the way down it. */
async function dragOn(
  type: string,
  pointer: string,
  fraction = 0.5,
): Promise<Event> {
  const target = row(pointer);
  if (!target) throw new Error(`no row ${pointer}`);
  vi.spyOn(target, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 200, ROW_HEIGHT),
  );
  const event = dragEvent(type, fraction * ROW_HEIGHT);
  target.dispatchEvent(event);
  await flush();
  return event;
}

async function written(): Promise<void> {
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
}

beforeEach(async () => {
  runtime = stubMockupRuntime({ spec: spec(), blocks: [KPI, GRID] });
  viewer = await mountViewer();
  viewer.stream.emit("open", {});
  await viewer.publish("state", mockupState({ pages: [] }));
  await viewer.say({ type: "ready" });
  viewer.host
    .querySelector<HTMLElement>("[data-dms-mockup-panel-tab=layers]")
    ?.click();
  await flush();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("dragging a row of the Layers tab", () => {
  it("draws the indicator on the row under the cursor and clears it when the drag ends (fails when no zone is read off the row, or it outlives the drag)", async () => {
    await dragOn("dragstart", ALPHA);

    await dragOn("dragover", BETA, 0.1);
    expect(row(BETA)?.dataset.dmsMockupLayerDrop).toBe("before");
    await dragOn("dragover", BETA, 0.9);
    expect(row(BETA)?.dataset.dmsMockupLayerDrop).toBe("after");
    await dragOn("dragover", GRID_AT, 0.5);
    expect(row(BETA)?.dataset.dmsMockupLayerDrop).toBeUndefined();
    expect(row(GRID_AT)?.dataset.dmsMockupLayerDrop).toBe("inside");

    await dragOn("dragend", ALPHA);
    expect(
      viewer.host.querySelector("[data-dms-mockup-layer-drop]"),
    ).toBeNull();
  });

  it("offers no drop over the dragged row itself (fails when a node can be dropped on itself)", async () => {
    await dragOn("dragstart", ALPHA);
    await dragOn("dragover", BETA, 0.9);
    await dragOn("dragover", ALPHA, 0.5);

    expect(
      viewer.host.querySelector("[data-dms-mockup-layer-drop]"),
    ).toBeNull();
  });

  it("does not let a row another viewer holds be dragged, nor take a node into it (fails when a held row is draggable, or the indicator offers a drop the edit refuses)", async () => {
    await viewer.publish("presence", {
      viewers: [{ name: "Bea", mine: false }],
      locks: [{ name: "Bea", mine: false, page: "orders", path: GRID_AT }],
    });

    expect(row(GRID_AT)?.getAttribute("draggable")).toBe("false");
    expect(row(ALPHA)?.getAttribute("draggable")).toBe("true");

    await dragOn("dragstart", ALPHA);
    await dragOn("dragover", GRID_AT, 0.5);
    expect(
      viewer.host.querySelector("[data-dms-mockup-layer-drop]"),
    ).toBeNull();
    await dragOn("dragover", BETA, 0.9);
    expect(row(BETA)?.dataset.dmsMockupLayerDrop).toBe("after");
  });

  it("reorders the page and saves the spec when a row is dropped below another (fails when the drop edits nothing, or counts the dragged row twice)", async () => {
    await dragOn("dragstart", ALPHA);
    await dragOn("dragover", BETA, 0.9);
    await dragOn("drop", BETA, 0.9);
    await written();

    expect(treeIds()).toEqual(["beta", "alpha", "gamma", "grid"]);
    expect(
      [...viewer.host.querySelectorAll("[data-dms-mockup-layer]")].map(
        (entry) => entry.getAttribute("data-dms-mockup-layer"),
      ),
    ).toHaveLength(4);
  });

  it("nests a row in a container by its middle (fails when the drop lands beside the container)", async () => {
    await dragOn("dragstart", GAMMA);
    await dragOn("dragover", GRID_AT, 0.5);
    await dragOn("drop", GRID_AT, 0.5);
    await written();

    expect(treeIds()).toEqual(["alpha", "beta", "grid"]);
    expect(
      runtime.file.spec.pages[0]?.tree[2]?.children?.map((node) => node.id),
    ).toEqual(["gamma"]);
  });

  it("changes nothing when the drop is refused (fails when a drop over the dragged row is written)", async () => {
    await dragOn("dragstart", ALPHA);
    await dragOn("dragover", ALPHA, 0.5);
    await dragOn("drop", ALPHA, 0.5);
    await written();

    expect(treeIds()).toEqual(["alpha", "beta", "gamma", "grid"]);
    expect(runtime.file.spec).toEqual(spec());
  });
});
