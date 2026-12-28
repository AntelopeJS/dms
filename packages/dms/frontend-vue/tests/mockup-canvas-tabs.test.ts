// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { dotGridStyle } from "../layers/dms-ui/app/entries/utils/dotGrid";
import { fitCamera } from "../layers/dms-ui/app/entries/utils/mockupOverview";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import { LOYALTY_BANNER } from "./helpers/components-focus";
import { CUSTOMERS } from "./helpers/mockup-entities";
import { flush, mockupPage, mockupState } from "./helpers/mockup-runtime";
import {
  BOARD_SIZE,
  CANVAS_SIZE,
  CARD_BOX,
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
  it("gives the Design system the Diagramme toolbar's controls, its fit label and no comment tool (fails when the tab keeps the reduced bar without zoom, draws the comment tool, or keeps another canvas's fit label)", async () => {
    tab = await mountTab("design");
    const toolbar = toolbarOf(tab, "design");

    expect(toolbar).not.toBeNull();
    for (const selector of SHARED_CONTROLS) {
      expect(toolbar?.querySelector(selector), selector).not.toBeNull();
    }
    expect(toolbar?.querySelector(COMMENT)).toBeNull();
    expect(toolbar?.getAttribute("data-dms-mockup-zoom-scope")).toBe("design");
    expect(
      toolbar
        ?.querySelector("[data-dms-canvas-fit]")
        ?.getAttribute("aria-label"),
    ).toBe("dms.mockup.design_fit");
  });

  it("gives the Design system's Focus view the toolbar's controls and design chip, its own fit label and no comment tool (fails when Focus floats the bar without its zoom, or draws the comment tool)", async () => {
    tab = await mountTab("design", undefined, CANVAS_BLOCKS);
    await tab.openFocus("block:SearchToolbar");
    const toolbar = toolbarOf(tab, "design");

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
    tab = await mountTab("design");
    await tab.open("pages");
    const toolbar = toolbarOf(tab, "pages");

    for (const selector of SHARED_CONTROLS) {
      expect(toolbar?.querySelector(selector), selector).not.toBeNull();
    }
    expect(toolbar?.querySelector(COMMENT)).not.toBeNull();
  });

  it("drives the zoom of the Design system from its buttons: in, out, back to 100% on the level (fails when a tab's buttons drive another tab's camera)", async () => {
    tab = await mountTab("design");
    await click(tab, "[data-dms-canvas-zoom-in]");
    const zoomedIn = tab.camera().zoom;
    await click(tab, "[data-dms-canvas-zoom-out]");
    const zoomedOut = tab.camera().zoom;
    await click(tab, "[data-dms-canvas-zoom-level]");

    expect(zoomedIn).toBeGreaterThan(zoomedOut);
    expect(tab.camera().zoom).toBe(1);
  });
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

  it("keeps the Hand from Pages into the DB explorer, and a Select chosen there on Pages and the Design system after it closes (fails when the explorer keeps a tool of its own, or a tab resets the choice)", async () => {
    tab = await mountTab("design");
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

    await tab.open("design");
    expect(pressed(tab, "design", POINTER)).toBe("true");
    expect(pressed(tab, "design", HAND)).toBe("false");
  });
});

/** The room a fit keeps clear of the canvas's edges. */
const FIT_PADDING = 72;

/** The bounds of the world with the cards laid out in a row: the board at the origin, then one box per card. */
function worldBounds(mounted: MountedTab) {
  const cards = mounted.findAll("[data-dms-component-card]").length;
  return {
    x: 0,
    y: 0,
    width: Math.max(
      BOARD_SIZE.width,
      (cards - 1) * CARD_BOX.gap + CARD_BOX.width,
    ),
    height: Math.max(BOARD_SIZE.height, CARD_BOX.height),
  };
}

describe("the Design system canvas", () => {
  const mountWithCards = () =>
    mountTab("design", undefined, CANVAS_BLOCKS, undefined, {
      cardLayout: true,
    });

  it("opens on the board and every card at once, as large as they fit (fails when it opens on the board's width alone, or on the cards without the board)", async () => {
    tab = await mountWithCards();

    expect(tab.findAll("[data-dms-component-card]").length).toBeGreaterThan(5);
    expect(tab.camera()).toEqual(
      fitCamera(worldBounds(tab), CANVAS_SIZE, FIT_PADDING),
    );
  });

  it("shows the board alone while it has no card to show beside it, and every frame once the cards are drawn (fails when the cards stay out of the fit)", async () => {
    tab = await mountTab("design");

    expect(tab.camera()).toEqual(
      fitCamera({ x: 0, y: 0, ...BOARD_SIZE }, CANVAS_SIZE, FIT_PADDING),
    );
  });

  it("keeps where the person moved it, and Fit comes back to every frame (fails when Fit shows only the board or leaves the camera where it was)", async () => {
    tab = await mountWithCards();
    const fitted = tab.camera();
    await wheel(tab, {
      ctrlKey: true,
      deltaY: -300,
      clientX: 300,
      clientY: 300,
    });
    expect(tab.camera().zoom).toBeGreaterThan(fitted.zoom);
    const moved = tab.camera();
    await tab.measure();
    expect(tab.camera()).toEqual(moved);

    await click(tab, "[data-dms-canvas-fit]");

    expect(tab.camera()).toEqual(fitted);
  });

  it("moves the camera to the role card a Health finding names instead of scrolling (fails when the card stays off screen below the first screen of the canvas)", async () => {
    tab = await mountTab(
      "design",
      WHITE_ON_PRIMARY_LIGHT,
      CANVAS_BLOCKS,
      undefined,
      { cardLayout: true },
    );
    await click(tab, "[data-dms-canvas-zoom-level]");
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

  it("closes Focus to show the role a finding is about (fails when Focus stays open over the role card)", async () => {
    tab = await mountTab("design", WHITE_ON_PRIMARY_LIGHT, CANVAS_BLOCKS);
    await tab.openFocus("block:SearchToolbar");
    await click(tab, "[data-dms-mockup-health]");
    await click(
      tab,
      '[data-dms-mockup-mode-view="design"] [data-dms-health-finding="contrast"] [data-dms-health-go]',
    );

    expect(tab.find("[data-dms-design-focused]")).not.toBeNull();
    expect(tab.find("[data-dms-focus-stage]")).toBeNull();
  });
});

describe("the dot grid of the Design system canvas", () => {
  it("is the shared grid at the canvas's camera, as it zooms (fails when the canvas draws a grid of its own, or leaves it where the camera was)", async () => {
    const mounted = await mountTab("design");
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
});

describe("the Design system canvas once a composition's file is gone or new", () => {
  const comeBack = async () => {
    window.dispatchEvent(new Event("focus"));
    await settle();
  };

  it("zooms the canvas on screen after the composition in Focus is gone (fails when Focus stays open for the node it no longer draws, so the buttons move its hidden camera)", async () => {
    const compositions: object[] = [
      LOYALTY_BANNER,
      { ...LOYALTY_BANNER, name: "tier-pill" },
    ];
    tab = await mountTab("design", undefined, CANVAS_BLOCKS, undefined, {
      compositions,
    });
    await tab.openFocus("composition:loyalty-banner");
    expect(tab.find("[data-dms-focus-view]")).not.toBeNull();

    compositions.shift();
    await comeBack();
    expect(tab.find("[data-dms-focus-view]")).toBeNull();
    const before = tab.camera().zoom;
    tab.find("[data-dms-canvas-zoom-in]")?.click();
    await settle();

    expect(tab.camera().zoom).toBeGreaterThan(before);
  });

  it("walks with the arrows to a composition listed after the cards were measured (fails when only a new size measures them, so the card is on the canvas and out of reach)", async () => {
    const compositions: object[] = [LOYALTY_BANNER];
    tab = await mountTab("design", undefined, CANVAS_BLOCKS, undefined, {
      compositions,
      cardLayout: true,
    });
    await tab.measure();
    compositions.push({ ...LOYALTY_BANNER, name: "vip-card" });
    await comeBack();

    await click(tab, '[data-dms-component-card="composition:loyalty-banner"]');
    tab.canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    await settle();

    expect(
      tab.find("[data-dms-component-card][data-selected]")?.dataset
        .dmsComponentCard,
    ).toBe("composition:vip-card");
  });
});
