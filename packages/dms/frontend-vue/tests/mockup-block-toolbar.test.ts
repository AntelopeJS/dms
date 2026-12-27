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
const TOOLBAR_HEIGHT = 28;
/** The band at the canvas's top its chrome draws over, and the gap between the toolbar and the box it sits on. */
const CHROME_BAND = 56;
const GAP = 4;
/** Where the overlay's layer starts on screen, below the canvas's top at 0: 24px down before any scroll. */
let layerTop = 24;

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
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute("data-dms-mockup-toolbar") ? TOOLBAR_HEIGHT : 0;
    },
  });
  layerTop = 24;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const top = this.hasAttribute("data-dms-mockup-overlay") ? layerTop : 0;
      return new DOMRect(0, top, CANVAS_WIDTH, 600);
    },
  );
  stubMockupRuntime({ spec: SPEC, blocks: [KPI_TYPE] });
  vi.stubGlobal("ResizeObserver", ObserveOnce);
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth");
  Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The toolbar of the block selected at `x`, and at `y` with `height`, as the editor draws it. */
async function toolbarOver(
  x: number,
  { y = 600, height = 60 } = {},
): Promise<HTMLElement | null> {
  await viewer.say({ type: "select", path: "block-0" });
  await viewer.say({
    type: "layout",
    blocks: [{ path: "block-0", rect: { x, y, width: 100, height } }],
  });
  await flush();
  return viewer.host.querySelector<HTMLElement>("[data-dms-mockup-toolbar]");
}

/** The first line of the layer, in the page's pixels, that shows below the canvas's chrome. */
const visibleTop = () => (CHROME_BAND - layerTop) / SCALE;
const placement = (toolbar: HTMLElement | null) => ({
  top: Number.parseFloat(toolbar?.style.top ?? "NaN"),
  isAbove: toolbar?.style.transform.includes("translateY(-100%)") ?? false,
});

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

describe("where the toolbar of the selected block sits", () => {
  it("sits above the block when the canvas shows room for it there (fails when every toolbar moves inside its block)", async () => {
    const toolbar = await toolbarOver(0, { y: 1000 });

    expect(placement(toolbar)).toEqual({ top: 1000 - GAP, isAbove: true });
  });

  it("moves inside the top edge of a block flush with the top of the page, below the canvas's chrome (fails when it stays above, clipped by the canvas or under its chrome)", async () => {
    const toolbar = await toolbarOver(0, { y: 0, height: 2000 });

    expect(placement(toolbar)).toEqual({
      top: visibleTop() + GAP,
      isAbove: false,
    });
  });

  it("stays pinned in view while a tall block's top is scrolled out, following the scroll, and never past the block's bottom (fails when it leaves with the block's top)", async () => {
    layerTop = -3000;
    const toolbar = await toolbarOver(0, { y: 2000, height: 40000 });
    expect(placement(toolbar)).toEqual({
      top: visibleTop() + GAP,
      isAbove: false,
    });

    layerTop = -5000;
    viewer.host
      .querySelector("[data-dms-mockup-canvas]")
      ?.dispatchEvent(new Event("scroll"));
    await flush();
    expect(placement(toolbar).top).toBeCloseTo(visibleTop() + GAP, 5);

    const short = await toolbarOver(0, { y: 2000, height: 200 });
    expect(placement(short).top).toBeCloseTo(
      2000 + 200 - TOOLBAR_HEIGHT / SCALE - GAP,
      5,
    );
  });
});

describe("the Tune button of the toolbar", () => {
  it("is an icon with the atom's name as its accessible name and its tooltip, and no text beside it (fails when the label stays written in the toolbar)", async () => {
    await viewer.say({
      type: "select",
      path: "block-0",
      atom: { atom: "button", variant: "neutral-outline" },
    });
    await viewer.say({
      type: "layout",
      blocks: [
        { path: "block-0", rect: { x: 0, y: 600, width: 100, height: 60 } },
      ],
    });
    await flush();

    const tune = viewer.host.querySelector<HTMLElement>(
      "[data-dms-mockup-tune]",
    );
    expect(tune).not.toBeNull();
    expect(tune?.textContent?.trim()).toBe("");
    const name = tune?.getAttribute("aria-label");
    expect(name).toContain("tune_atom");
    expect(tune?.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
      name,
    );
  });

  it("is not offered for a part of another block clicked while an edit is being written, which selects nothing (fails when the part clicked is kept for the block still selected)", async () => {
    expect(await toolbarOver(0)).not.toBeNull();
    const title = viewer.host.querySelector<HTMLInputElement>(
      "[data-dms-mockup-field=title] input",
    );
    if (!title) throw new Error("no title field");
    title.value = "Turnover";
    title.dispatchEvent(new Event("input"));
    await flush();

    await viewer.say({
      type: "select",
      path: "block-1",
      atom: { atom: "button", variant: "neutral-outline" },
    });
    await flush();

    expect(viewer.host.querySelector("[data-dms-mockup-tune]")).toBeNull();
  });
});
