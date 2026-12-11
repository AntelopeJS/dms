// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { dotGridStyle } from "../layers/dms-ui/app/entries/utils/dotGrid";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import { CUSTOMERS } from "./helpers/mockup-entities";
import { flush, mockupPage, mockupState } from "./helpers/mockup-runtime";
import {
  BOARD_SIZE,
  CANVAS_SIZE,
  ROLE_CARD,
  mountTab,
  type CanvasTab,
  type MountedTab,
} from "./helpers/mockup-mode-canvas";

let tab: MountedTab | undefined;

afterEach(() => {
  tab?.unmount();
  tab = undefined;
});

const WHITE_ON_PRIMARY_LIGHT = {
  theme: {},
  tokens: {
    base: {},
    light: {
      ui: {
        "on-primary": {
          $type: "color",
          $value: { colorSpace: "srgb", components: [1, 1, 1], hex: "#ffffff" },
        },
      },
    },
    dark: {},
  },
};

const SHARED_CONTROLS = [
  "[data-dms-canvas-tool-pointer]",
  "[data-dms-canvas-tool-hand]",
  "[data-dms-canvas-undo]",
  "[data-dms-canvas-redo]",
  "[data-dms-canvas-scheme]",
  "[data-dms-canvas-zoom-out]",
  "[data-dms-canvas-zoom-level]",
  "[data-dms-canvas-zoom-in]",
  "[data-dms-canvas-fit]",
] as const;

const COMMENT = "[data-dms-mockup-comment]";

async function settle(): Promise<void> {
  for (let round = 0; round < 6; round += 1) await flush();
}

/** The toolbar of the mode `mode` draws, which each mode of the editor has its own of. */
function toolbarOf(mounted: MountedTab, mode: CanvasTab | "pages") {
  return mounted.find(
    `[data-dms-mockup-mode-view="${mode}"] [data-dms-mockup-viewer-toolbar]`,
  );
}

function click(mounted: MountedTab, selector: string): Promise<void> {
  mounted.find(selector)?.click();
  return settle();
}

function wheel(mounted: MountedTab, init: WheelEventInit): Promise<void> {
  mounted.canvas.dispatchEvent(
    new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }),
  );
  return settle();
}

describe("the toolbar of each tab", () => {
  it.each(["components", "design"] as const)(
    "gives %s the Diagramme toolbar's controls and no comment tool (fails when the tab keeps the reduced bar without zoom, or draws the comment tool)",
    async (name) => {
      tab = await mountTab(name);
      const toolbar = toolbarOf(tab, name);

      expect(toolbar).not.toBeNull();
      for (const selector of SHARED_CONTROLS) {
        expect(toolbar?.querySelector(selector), selector).not.toBeNull();
      }
      expect(toolbar?.querySelector(COMMENT)).toBeNull();
    },
  );

  it("gives Components' Focus view the Components toolbar's controls and design chip, its own fit label and no comment tool (fails when Focus floats the bar without its zoom, or draws the comment tool)", async () => {
    tab = await mountTab("components", undefined, CANVAS_BLOCKS);
    await tab.openFocus("block:SearchToolbar");
    const toolbar = toolbarOf(tab, "components");

    expect(tab.find("[data-dms-focus-stage]")).not.toBeNull();
    for (const selector of SHARED_CONTROLS) {
      expect(toolbar?.querySelector(selector), selector).not.toBeNull();
    }
    expect(toolbar?.querySelector(COMMENT)).toBeNull();
    expect(toolbar?.querySelector("[data-dms-design-chip]")).not.toBeNull();
    expect(toolbar?.getAttribute("data-dms-mockup-zoom-scope")).toBe(
      "components-focus",
    );
    expect(
      toolbar
        ?.querySelector("[data-dms-canvas-fit]")
        ?.getAttribute("aria-label"),
    ).toBe("dms.mockup.components_focus_fit");
  });

  it("keeps the comment tool on Pages (fails when the comment tool leaves Pages with the other tabs)", async () => {
    tab = await mountTab("components");
    await tab.open("pages");
    const toolbar = toolbarOf(tab, "pages");

    for (const selector of SHARED_CONTROLS) {
      expect(toolbar?.querySelector(selector), selector).not.toBeNull();
    }
    expect(toolbar?.querySelector(COMMENT)).not.toBeNull();
  });

  it.each(["components", "design"] as const)(
    "drives the zoom of %s from its buttons: in, out, back to 100% on the level (fails when a tab's buttons drive another tab's camera)",
    async (name) => {
      tab = await mountTab(name);
      await click(tab, "[data-dms-canvas-zoom-in]");
      const zoomedIn = tab.camera().zoom;
      await click(tab, "[data-dms-canvas-zoom-out]");
      const zoomedOut = tab.camera().zoom;
      await click(tab, "[data-dms-canvas-zoom-level]");

      expect(zoomedIn).toBeGreaterThan(zoomedOut);
      expect(tab.camera().zoom).toBe(1);
    },
  );
});

describe("the tool across the tabs and the DB explorer", () => {
  const HAND = "[data-dms-canvas-tool-hand]";
  const POINTER = "[data-dms-canvas-tool-pointer]";
  const DATABASE =
    '[data-dms-mockup-view] [aria-label="dms.mockup.view_database"]';
  const PAGES = '[data-dms-mockup-view] [aria-label="dms.mockup.view_pages"]';

  const pressed = (
    mounted: MountedTab,
    mode: CanvasTab | "pages",
    tool: string,
  ) =>
    toolbarOf(mounted, mode)?.querySelector(tool)?.getAttribute("aria-pressed");

  it("keeps the Hand from Pages into the DB explorer, and a Select chosen there on Pages, Components and Design after it closes (fails when the explorer keeps a tool of its own, or a tab resets the choice)", async () => {
    tab = await mountTab("components");
    await tab.viewer.publish(
      "state",
      mockupState({ pages: [mockupPage()], entities: [CUSTOMERS] }),
    );
    await click(tab, PAGES);
    toolbarOf(tab, "pages")?.querySelector<HTMLElement>(HAND)?.click();
    await settle();

    await click(tab, DATABASE);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await settle();
    expect(pressed(tab, "pages", HAND)).toBe("true");

    toolbarOf(tab, "pages")?.querySelector<HTMLElement>(POINTER)?.click();
    await settle();
    await click(tab, PAGES);
    expect(pressed(tab, "pages", POINTER)).toBe("true");

    await tab.open("components");
    expect(pressed(tab, "components", POINTER)).toBe("true");
    expect(pressed(tab, "components", HAND)).toBe("false");

    await tab.open("design");
    expect(pressed(tab, "design", POINTER)).toBe("true");
    expect(pressed(tab, "design", HAND)).toBe("false");
  });
});

describe("the Design system canvas", () => {
  it("opens with the board's width in view, from its top, at 100% when the canvas is wider (fails when it opens fitted to the whole board, which shrinks a 1088x1600 board to the canvas's height)", async () => {
    tab = await mountTab("design");
    const { x, y, zoom } = tab.camera();

    expect(zoom).toBe(1);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + BOARD_SIZE.width * zoom).toBeLessThanOrEqual(CANVAS_SIZE.width);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(80);
  });

  it("fits the board's width on a narrower canvas, and Fit comes back to it (fails when Fit shows the whole board or leaves the camera where it was)", async () => {
    tab = await mountTab("design");
    const narrow = { width: 640, height: CANVAS_SIZE.height };
    await tab.measure(narrow);
    await click(tab, "[data-dms-canvas-fit]");
    const fitted = tab.camera();
    await wheel(tab, {
      ctrlKey: true,
      deltaY: -300,
      clientX: 300,
      clientY: 300,
    });
    expect(tab.camera().zoom).toBeGreaterThan(fitted.zoom);
    await click(tab, "[data-dms-canvas-fit]");

    expect(tab.camera()).toEqual(fitted);
    expect(BOARD_SIZE.width * fitted.zoom).toBeLessThanOrEqual(narrow.width);
    expect(BOARD_SIZE.width * fitted.zoom).toBeGreaterThan(narrow.width * 0.8);
    expect(fitted.y).toBeLessThan(80);
  });

  it("never zooms under 25%, by fit, buttons or wheel (fails when the floor is the canvases' 2% or a fit goes under it)", async () => {
    tab = await mountTab("design");
    await tab.measure({ width: 300, height: CANVAS_SIZE.height });
    await click(tab, "[data-dms-canvas-fit]");
    expect(tab.camera().zoom).toBe(0.25);
    for (let step = 0; step < 4; step += 1) {
      await click(tab, "[data-dms-canvas-zoom-out]");
    }
    await wheel(tab, {
      ctrlKey: true,
      deltaY: 2000,
      clientX: 150,
      clientY: 300,
    });

    expect(tab.camera().zoom).toBe(0.25);
  });

  it("moves the camera to the role card a Health finding names instead of scrolling (fails when the card stays off screen below the first screen of the canvas)", async () => {
    tab = await mountTab("design", WHITE_ON_PRIMARY_LIGHT);
    const before = tab.camera();
    const cardBottom = ROLE_CARD.primary.top + ROLE_CARD.primary.height;
    expect(before.y + cardBottom * before.zoom).toBeGreaterThan(
      CANVAS_SIZE.height,
    );

    await click(tab, "[data-dms-mockup-health]");
    await click(tab, "[data-dms-health-go]");
    const after = tab.camera();

    expect(after.zoom).toBe(before.zoom);
    expect(after.y + ROLE_CARD.primary.top * after.zoom).toBeGreaterThanOrEqual(
      0,
    );
    expect(after.y + cardBottom * after.zoom).toBeLessThanOrEqual(
      CANVAS_SIZE.height,
    );
  });
});

describe.each(["components", "design"] as const)(
  "the dot grid of the %s canvas",
  (name) => {
    it("is the shared grid at the canvas's camera, as it zooms (fails when the canvas draws a grid of its own, or leaves it where the camera was)", async () => {
      const mounted = await mountTab(name);
      tab = mounted;
      const drawn = () => {
        const { backgroundImage, backgroundSize, backgroundPosition } =
          mounted.canvas.style;
        return { backgroundImage, backgroundSize, backgroundPosition };
      };
      expect(drawn()).toEqual(dotGridStyle(mounted.camera()));

      await wheel(mounted, {
        ctrlKey: true,
        deltaY: 400,
        clientX: 300,
        clientY: 200,
      });
      expect(mounted.camera().zoom).toBeLessThan(1);
      expect(drawn()).toEqual(dotGridStyle(mounted.camera()));
    });
  },
);
