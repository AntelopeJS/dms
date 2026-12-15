// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import type { FakeSystem } from "./helpers/mockup-design-systems";
import { flush } from "./helpers/mockup-runtime";
import {
  CANVAS_SIZE,
  CARD_BOX,
  mountTab,
  type MountedTab,
} from "./helpers/mockup-mode-canvas";

const K = "dms.mockup.design_system";
const DEFAULT: FakeSystem = { name: "default", platform: true, seq: 1 };
const SUMMER: FakeSystem = { name: "summer", platform: false, seq: 3 };
const DESIGN = '[data-dms-mockup-mode-view="design"]';
const BOARD_WIDTH = 1088;
const COLUMN_GAP = 200;

let tab: MountedTab | undefined;

afterEach(() => {
  tab?.unmount();
  tab = undefined;
});

/** The editor on its Design system tab over the canvas blocks, the system `named` read, its cards given a box each. */
async function mountDesign(
  systems: FakeSystem[] = [DEFAULT, SUMMER],
  named?: string,
): Promise<MountedTab> {
  const mounted = await mountTab(
    "design",
    undefined,
    CANVAS_BLOCKS,
    (design) => {
      design.systems = systems;
      design.system = systems.find((entry) => entry.name === named);
    },
    { cardLayout: true },
  );
  tab = mounted;
  return mounted;
}

function inDesign(mounted: MountedTab, selector: string): HTMLElement | null {
  return mounted.find(`${DESIGN} ${selector}`);
}

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

describe("the editor's tabs", () => {
  it("has one tab for the design system and its components, and no Components tab (fails when a tab of its own comes back for the components)", async () => {
    const mounted = await mountDesign();

    expect(
      mounted
        .findAll('[data-dms-mockup-mode-switch] [role="radio"]')
        .map((segment) => segment.getAttribute("aria-label")),
    ).toEqual([
      "dms.mockup.view_pages",
      "dms.mockup.view_database",
      "dms.mockup.mode_design",
    ]);
    expect(mounted.find('[data-dms-mockup-mode-view="components"]')).toBeNull();
    expect(inDesign(mounted, "[data-dms-design-board]")).not.toBeNull();
    expect(inDesign(mounted, "[data-dms-component-card]")).not.toBeNull();
  });
});

describe("the canvas of the Design system tab", () => {
  it("draws the board in a column at the world's origin, which the lanes follow from left to right, atoms, molecules, organisms, then the project's, the first a column gap after the board (fails when the board is drawn over the cards, or after them, or the lanes start at the origin)", async () => {
    const mounted = await mountDesign();
    const world = mounted.find("[data-dms-components-world]");
    const column = world?.querySelector<HTMLElement>(
      ":scope > [data-dms-design-frame]",
    );

    expect(column).not.toBeNull();
    expect(world?.firstElementChild).toBe(column);
    expect(column?.style.width).toBe(`${BOARD_WIDTH}px`);
    expect(column?.style.left).toBe("");
    expect(column?.querySelector("[data-dms-design-board]")).not.toBeNull();
    const lanes = [
      ...(world?.querySelectorAll<HTMLElement>(".dms-components-column") ?? []),
    ];
    expect(
      lanes.map((lane) => lane.querySelector("[data-dms-components-lane]")),
    ).toHaveLength(4);
    expect(
      lanes.map(
        (lane) =>
          lane.querySelector<HTMLElement>("[data-dms-components-lane]")?.dataset
            .dmsComponentsLane,
      ),
    ).toEqual(["atom", "molecule", "organism", "project"]);
    const lefts = lanes.map((lane) => Number.parseFloat(lane.style.left));
    expect(lefts[0]).toBe(BOARD_WIDTH + COLUMN_GAP);
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    expect(new Set(lefts).size).toBe(4);
  });

  it("names the board with the name of the system read and the canvas's scheme as its subtitle, and draws no atom sample and no live notice (fails when the board names the brand or keeps the samples)", async () => {
    const mounted = await mountDesign([DEFAULT, SUMMER], "summer");

    expect(
      inDesign(
        mounted,
        "[data-dms-design-board] header h2",
      )?.textContent?.trim(),
    ).toBe("summer");
    expect(
      inDesign(
        mounted,
        "[data-dms-design-board] header p",
      )?.textContent?.trim(),
    ).toBe(`${K}.scheme_light`);
    expect(inDesign(mounted, "[data-dms-design-sample]")).toBeNull();
    expect(inDesign(mounted, "[data-dms-design-live]")).toBeNull();
    expect(
      inDesign(
        mounted,
        '[data-dms-design-type-card="scale"]',
      )?.classList.contains("col-span-full"),
    ).toBe(true);
  });

  it("deselects on a press on the board's bare area, and keeps the selection on a press on one of the board's buttons (fails when the board swallows the press, or a button of it clears the selection)", async () => {
    const mounted = await mountDesign();
    const press = async (target: Element | null) => {
      target?.dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true, button: 0 }),
      );
      await settle();
    };
    const selected = () =>
      mounted.find("[data-dms-component-card][data-selected]")?.dataset
        .dmsComponentCard ?? null;

    mounted.find('[data-dms-component-card="buttons"]')?.click();
    await settle();
    expect(selected()).toBe("buttons");

    await press(inDesign(mounted, "[data-dms-design-board] header"));
    expect(selected()).toBeNull();

    mounted.find('[data-dms-component-card="buttons"]')?.click();
    await settle();
    await press(inDesign(mounted, "[data-dms-design-board] button"));
    expect(selected()).toBe("buttons");

    await press(inDesign(mounted, "[data-dms-design-frame]"));
    expect(selected()).toBeNull();
  });

  it("shows the loading or failed status in the board's place in the world, over no card, and leaves the board out of the world (fails when the status covers the whole canvas, or the missing board still holds a frame)", async () => {
    const mounted = await mountTab(
      "design",
      undefined,
      CANVAS_BLOCKS,
      (design) => {
        design.answer = () => {
          throw new Error("The design is offline");
        };
      },
      { cardLayout: true },
    );
    tab = mounted;
    await settle();

    const status = inDesign(mounted, "[data-dms-design-empty]");
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.textContent).toContain(`${K}.load_failed`);
    expect(status?.closest("[data-dms-components-world]")).not.toBeNull();
    expect(inDesign(mounted, "[data-dms-design-board]")).toBeNull();
    expect(inDesign(mounted, "[data-dms-design-frame]")).toBeNull();
    expect(
      mounted
        .findAll(`${DESIGN} [data-dms-canvas-minimap-frame]`)
        .some((frame) => frame.dataset.dmsCanvasMinimapFrame === "board"),
    ).toBe(false);
    expect(inDesign(mounted, "[data-dms-component-card]")).not.toBeNull();
  });
});

describe("the minimap of the Design system canvas", () => {
  const MINIMAP = "[data-dms-canvas-minimap]";
  const frames = (mounted: MountedTab) =>
    mounted
      .findAll(`${DESIGN} [data-dms-canvas-minimap-frame]`)
      .map((frame) => frame.dataset.dmsCanvasMinimapFrame);

  it("sits in the bottom right corner above the toolbar's row, with the board first and then a rectangle for each card, and the one of the view (fails when the canvas has no minimap, sits on the toolbar's row where it covers the zoom and fit, or leaves the board out of it)", async () => {
    const mounted = await mountDesign();
    const cards = mounted
      .findAll(`${DESIGN} [data-dms-component-card]`)
      .map((card) => card.dataset.dmsComponentCard);

    const minimap = inDesign(mounted, MINIMAP);
    expect(minimap).not.toBeNull();
    expect(minimap?.classList.contains("bottom-20")).toBe(true);
    expect(minimap?.classList.contains("right-4")).toBe(true);
    expect(inDesign(mounted, "[data-dms-canvas-minimap-view]")).not.toBeNull();
    expect(frames(mounted)).toEqual(["board", ...cards]);
  });

  it("brings the card under a click to the middle of the canvas (fails when a click pans the other way, or reads the minimap's pixels as the canvas's)", async () => {
    const mounted = await mountDesign();
    const cards = mounted
      .findAll(`${DESIGN} [data-dms-component-card]`)
      .map((card) => card.dataset.dmsComponentCard);
    const last = cards.at(-1);
    const rect = mounted.find(
      `${DESIGN} [data-dms-canvas-minimap-frame="${last}"]`,
    );
    const at = (name: string) => Number(rect?.getAttribute(name));

    mounted.find(`${DESIGN} ${MINIMAP} svg`)?.dispatchEvent(
      new MouseEvent("pointerdown", {
        clientX: at("x") + at("width") / 2,
        clientY: at("y") + at("height") / 2,
        button: 0,
        bubbles: true,
        cancelable: true,
      }),
    );
    await settle();

    const { x, y, zoom } = mounted.camera();
    const centre = {
      x: ((cards.length - 1) * CARD_BOX.gap + CARD_BOX.width / 2) * zoom + x,
      y: (CARD_BOX.height / 2) * zoom + y,
    };
    expect(centre.x).toBeCloseTo(CANVAS_SIZE.width / 2, 3);
    expect(centre.y).toBeCloseTo(CANVAS_SIZE.height / 2, 3);
  });

  it("is hidden while Focus is over the canvas, and back once Focus is left (fails when the minimap floats over Focus)", async () => {
    const mounted = await mountDesign();
    await mounted.openFocus("block:SearchToolbar");

    expect(inDesign(mounted, MINIMAP)).toBeNull();

    mounted
      .find("[data-dms-focus-stage]")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    await settle();

    expect(inDesign(mounted, MINIMAP)).not.toBeNull();
  });

  it("is gone while another tab shows, and back with the tab (fails when the hidden canvas keeps a minimap mounted)", async () => {
    const mounted = await mountDesign();
    await mounted.open("pages");

    expect(inDesign(mounted, MINIMAP)).toBeNull();

    await mounted.open("design");

    expect(inDesign(mounted, MINIMAP)).not.toBeNull();
  });
});

describe("the settings panel of the Design system tab", () => {
  const PANEL = `${DESIGN} [data-dms-drawer="left"]`;
  const RAIL = `${PANEL} [data-dms-drawer-rail-label]`;

  it("sits at the left under a rail that reads Design system and the system's name, with the palette icon (fails when the settings stay at the right, or the rail names no system)", async () => {
    const mounted = await mountDesign([DEFAULT, SUMMER], "summer");

    const panel = mounted.find(PANEL);
    expect(panel?.getAttribute("aria-label")).toBe(`${K}.rail summer`);
    expect(mounted.find(RAIL)?.textContent?.trim()).toBe(`${K}.rail summer`);
    expect(
      panel?.querySelector('[data-dms-drawer-toggle] [name="i-ph-palette"]'),
    ).not.toBeNull();
    expect(panel?.querySelector("[data-dms-design-inspector]")).not.toBeNull();
    expect(
      mounted.find(
        `${DESIGN} [data-dms-drawer="right"] [data-dms-design-inspector]`,
      ),
    ).toBeNull();
  });

  it("folds to its rail, which stays, and opens again (fails when the panel has no rail to open it from)", async () => {
    const mounted = await mountDesign();

    mounted.find(`${PANEL} [data-dms-drawer-toggle]`)?.click();
    await settle();

    expect(mounted.find(PANEL)).toBeNull();
    const rail = mounted.find(
      `${DESIGN} [data-dms-drawer-rail="left"] [data-dms-drawer-toggle]`,
    );
    expect(rail?.getAttribute("aria-label")).toBe(`${K}.inspector_open`);

    rail?.click();
    await settle();

    expect(mounted.find(PANEL)).not.toBeNull();
  });

  it("keeps only the version, the ★ badge and a … menu in its top row, and no name (fails when the name or an action stays in the row)", async () => {
    const mounted = await mountDesign([DEFAULT, SUMMER]);
    const row = inDesign(
      mounted,
      "[data-dms-design-inspector] header > div:first-child",
    );

    expect(row?.querySelector("h2")).toBeNull();
    expect(
      row
        ?.querySelector("[data-dms-design-system-version]")
        ?.textContent?.trim(),
    ).toBe("v1");
    expect(
      row?.querySelector("[data-dms-design-system-platform]")?.textContent,
    ).toContain(`${K}.platform`);
    const menu = row?.querySelector("[data-dms-design-menu-open]");
    expect(menu?.getAttribute("aria-label")).toBe(`${K}.menu`);
    const outside = [
      "[data-dms-design-history-open]",
      "[data-dms-design-duplicate]",
      "[data-dms-design-set-platform]",
      "[data-dms-design-starts]",
    ].filter((selector) =>
      [...(row?.querySelectorAll(selector) ?? [])].some(
        (found) => !found.closest("[data-dms-design-menu]"),
      ),
    );
    expect(outside).toEqual([]);
  });

  it("lists History, Duplicate and Set as platform in the menu, then a separator and the starting points, the last action only on a system that is not the platform's (fails when an action is missing, out of order, or offered on the platform system)", async () => {
    const mounted = await mountDesign([DEFAULT, SUMMER], "summer");
    const menu = inDesign(mounted, "[data-dms-design-menu]");
    const order = [
      "[data-dms-design-history-open]",
      "[data-dms-design-duplicate]",
      "[data-dms-design-set-platform]",
      "[data-dms-design-menu-separator]",
      "[data-dms-design-starts]",
    ].map((selector) => menu?.querySelector(selector));

    expect(order.every((element) => element !== null)).toBe(true);
    order.slice(1).forEach((element, at) => {
      const before = order[at];
      expect(before && element && before.compareDocumentPosition(element)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });
    expect(menu?.textContent).toContain(`${K}.starts_title`);
    expect(
      menu?.querySelector("[data-dms-design-history-open]")?.textContent,
    ).toContain(`${K}.history`);
    expect(
      menu?.querySelector("[data-dms-design-duplicate]")?.textContent,
    ).toContain(`${K}.duplicate`);
    expect(
      menu?.querySelector("[data-dms-design-set-platform]")?.textContent,
    ).toContain(`${K}.set_platform`);
    expect(
      menu?.querySelector(
        '[data-dms-design-from-logo], [data-dms-design-start="dms-default"]',
      ),
    ).not.toBeNull();

    tab?.unmount();
    const platform = await mountDesign([DEFAULT, SUMMER]);
    expect(
      inDesign(
        platform,
        "[data-dms-design-menu] [data-dms-design-set-platform]",
      ),
    ).toBeNull();
    expect(
      inDesign(
        platform,
        "[data-dms-design-menu] [data-dms-design-history-open]",
      ),
    ).not.toBeNull();
  });

  it("keeps Simple and Advanced, and Export, visible in the panel (fails when the level switch or the export leaves the panel with the menu)", async () => {
    const mounted = await mountDesign();
    const panel = `${PANEL} [data-dms-design-inspector]`;

    expect(mounted.find(`${panel} [data-dms-design-level]`)).not.toBeNull();
    expect(
      mounted
        .find(`${panel} [data-dms-design-export]`)
        ?.closest("[data-dms-design-menu]") ?? null,
    ).toBeNull();
    expect(mounted.find(`${panel} [data-dms-design-export]`)).not.toBeNull();
  });
});

describe("the component inspector of the Design system tab", () => {
  const RIGHT = `${DESIGN} [data-dms-drawer="right"]`;

  it("is the right panel, says nothing is selected on a bare canvas, and has no request field at its foot (fails when the composer comes back, or the empty state is lost)", async () => {
    const mounted = await mountDesign();

    expect(
      mounted.find(`${RIGHT} [data-dms-components-inspector]`),
    ).not.toBeNull();
    expect(
      mounted.find(`${RIGHT} [data-dms-components-inspector-empty]`),
    ).not.toBeNull();

    mounted.find('[data-dms-component-card="buttons"]')?.click();
    await settle();

    expect(
      mounted.find(`${RIGHT} [data-dms-components-inspector-empty]`),
    ).toBeNull();
    expect(mounted.find("[data-dms-composer]")).toBeNull();
    expect(mounted.find("[data-dms-composer-input]")).toBeNull();
  });

  it("names the right rail after the selection, in capitals, the card and the variant of an atom, and the bare inspector with nothing selected (fails when the rail keeps the bare name over a selection)", async () => {
    const mounted = await mountDesign();
    const rail = () =>
      mounted
        .find(`${RIGHT} [data-dms-drawer-rail-label]`)
        ?.textContent?.trim();
    expect(rail()).toBe("DMS.MOCKUP.INSPECTOR");

    mounted
      .find("[data-dms-workshop-sample='button:neutral-outline:rest']")
      ?.click();
    await settle();

    const card =
      mounted
        .find("[data-dms-components-subject] p")
        ?.textContent?.split(" · ")[0]
        ?.trim() ?? "";
    expect(card).not.toBe("");
    const named = rail() ?? "";
    expect(named.startsWith("DMS.MOCKUP.INSPECTOR_NAMED ")).toBe(true);
    expect(named).toContain(card.toUpperCase().slice(0, 20));
    expect(named.endsWith("…")).toBe(true);
  });

  it("draws no ✕ and no icon tile in the inspector's header, the rail alone closing it (fails when the header repeats the rail's icon or offers a second way to close)", async () => {
    const mounted = await mountDesign();
    mounted
      .find("[data-dms-workshop-sample='button:neutral-outline:rest']")
      ?.click();
    await settle();
    expect(
      mounted.find(`${RIGHT} [data-dms-components-subject]`),
    ).not.toBeNull();
    expect(
      mounted.find(`${RIGHT} [data-dms-components-inspector-close]`),
    ).toBeNull();

    mounted.find('[data-dms-component-card="inputs"]')?.click();
    await settle();
    const header = mounted
      .find(`${RIGHT} [data-dms-components-inspector-title]`)
      ?.closest("header");
    expect(header).not.toBeNull();
    expect(header?.querySelector("button")).toBeNull();
    expect(header?.querySelector("[name]")).toBeNull();
  });

  it("floats the design system's history at the canvas's left corner and leaves the right panel to the inspector, folded or open (fails when the history takes the right panel, renames its rail or unfolds it)", async () => {
    const mounted = await mountDesign();
    mounted.find(`${RIGHT} [data-dms-drawer-toggle]`)?.click();
    await settle();
    expect(mounted.find(RIGHT)).toBeNull();

    mounted.find("[data-dms-design-history-open]")?.click();
    await settle();

    const panel = mounted.find("[data-dms-mockup-history-panel]");
    expect(panel?.getAttribute("data-dms-floating-panel")).toBe("left");
    expect(panel?.closest("[data-dms-drawer]")).toBeNull();
    expect(mounted.find(RIGHT)).toBeNull();
    expect(
      mounted.find(`${DESIGN} [data-dms-drawer-rail="right"]`),
    ).not.toBeNull();
  });

  it("names the history entry of the settings menu Hide history while the history is open (fails when the entry keeps its opening name)", async () => {
    const mounted = await mountDesign();
    const entry = () =>
      mounted.find("[data-dms-design-history-open]")?.textContent?.trim();
    expect(entry()).toBe("dms.mockup.design_system.history");

    mounted.find("[data-dms-design-history-open]")?.click();
    await settle();

    expect(entry()).toBe("dms.mockup.history_hide");
  });
});
