// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCKUP_WIDTHS } from "../layers/dms-ui/app/entries/utils/mockup";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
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

const SPEC: MockupSpecDocument = {
  version: 1,
  pages: [
    {
      id: "orders",
      title: "Orders",
      tree: [{ id: "revenue", type: "KpiCard", options: { title: "Revenue" } }],
    },
  ],
};

const STATE = mockupState({
  pages: [
    mockupPage({
      options: {},
      tree: [],
      paths: { "block-0": "/pages/0/tree/0" },
    }),
  ],
});

/** The canvas of the 1280px window with the Edit panel, the Inspector and a side panel open. */
const CANVAS_WIDTH = 264;
const LAYER_WIDTH = MOCKUP_WIDTHS.desktop;
const SCALE = CANVAS_WIDTH / LAYER_WIDTH;
const TOOLBAR_WIDTH = 170;
/** What the toolbar lays out to when its label is long: wider than the canvas. */
const WIDE_TOOLBAR_WIDTH = 290;
let toolbarWidth = TOOLBAR_WIDTH;

/** A resize observer that reports the size of what it observes as it starts, as the browser does. */
class ObserveOnce {
  constructor(
    private readonly callback: (entries: { contentRect: object }[]) => void,
  ) {}
  observe(): void {
    this.callback([{ contentRect: { width: CANVAS_WIDTH, height: 600 } }]);
  }
  unobserve(): void {}
  disconnect(): void {}
}

let viewer: MountedViewer;

beforeEach(async () => {
  toolbarWidth = TOOLBAR_WIDTH;
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get(this: HTMLElement) {
      if (this.hasAttribute("data-dms-mockup-toolbar")) return toolbarWidth;
      return this.hasAttribute("data-dms-mockup-overlay") ? LAYER_WIDTH : 0;
    },
  });
  stubMockupRuntime({ spec: SPEC, blocks: [KPI_TYPE] });
  vi.stubGlobal("ResizeObserver", ObserveOnce);
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth");
  vi.unstubAllGlobals();
});

/** The left of the toolbar of the block selected at `x`, as the editor draws it over a page 400px wide. */
async function toolbarOver(x: number): Promise<HTMLElement | null> {
  await viewer.say({ type: "select", path: "block-0" });
  await viewer.say({
    type: "layout",
    blocks: [{ path: "block-0", rect: { x, y: 100, width: 100, height: 60 } }],
  });
  await flush();
  return viewer.host.querySelector<HTMLElement>("[data-dms-mockup-toolbar]");
}

async function toolbarLeft(x: number): Promise<number> {
  const toolbar = await toolbarOver(x);
  return Number.parseFloat(toolbar?.style.left ?? "NaN");
}

describe("the toolbar of the selected block", () => {
  it("is pulled left until its last button is inside a 264px canvas, where a block near the right edge left the Delete button past it (fails when the toolbar is anchored at the block with no clamp)", async () => {
    const left = await toolbarLeft(1000);

    expect(left * SCALE + TOOLBAR_WIDTH).toBeCloseTo(CANVAS_WIDTH, 5);
  });

  it("stays over the block's own left edge where it fits (fails when every toolbar is pushed to the right edge or the left one)", async () => {
    expect(await toolbarLeft(120)).toBe(120);
    expect(await toolbarLeft(0)).toBe(0);
  });

  it("is held to the canvas's width, at the canvas's left edge, when it lays out wider than the canvas (fails when a long label pushes the Delete button past a 264px canvas)", async () => {
    toolbarWidth = WIDE_TOOLBAR_WIDTH;

    const toolbar = await toolbarOver(1000);

    expect(toolbar?.style.maxWidth).toBe(`${CANVAS_WIDTH}px`);
    expect(toolbar?.style.left).toBe("0px");
  });
});
