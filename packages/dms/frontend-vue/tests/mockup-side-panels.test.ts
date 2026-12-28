// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

type Side = "left" | "right";

let viewer: MountedViewer | undefined;

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

const find = (selector: string) =>
  defined(viewer).host.querySelector<HTMLElement>(selector);
const shown = () => ({
  left: find("[data-dms-mockup-edit-panel]") !== null,
  right: find("[data-dms-mockup-inspector]") !== null,
});
const rails = () => ({
  left: find('[data-dms-drawer-rail="left"]') !== null,
  right: find('[data-dms-drawer-rail="right"]') !== null,
});
const fold = (side: Side) =>
  find(`[data-dms-mockup-panel-close="${side}"]`)?.click();
const reopen = (side: Side) =>
  find(`[data-dms-mockup-panel-open="${side}"]`)?.click();

const bandName = (side: Side) =>
  find(`[data-dms-drawer-rail="${side}"] [data-dms-drawer-rail-label]`)
    ?.textContent;

const railName = () =>
  find(
    '[data-dms-drawer="right"] [data-dms-drawer-rail-label], [data-dms-drawer-rail="right"] [data-dms-drawer-rail-label]',
  )?.textContent;
const inspectorTitle = () =>
  find("[data-dms-mockup-inspector-title]")?.textContent?.trim();

function press(key: string): Promise<void> {
  window.dispatchEvent(new KeyboardEvent("keydown", { key }));
  return flush();
}

async function mountReady(): Promise<void> {
  stubMockupRuntime();
  await remount();
}

async function remount(): Promise<void> {
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
}

describe("side drawers of the viewer", () => {
  it("open both drawers on a first visit, and the fold button of each leaves a rail whose button opens it again (fails when a panel starts folded, folds to nothing, or its rail cannot open it)", async () => {
    await mountReady();
    expect(shown()).toEqual({ left: true, right: true });
    expect(rails()).toEqual({ left: false, right: false });

    fold("left");
    await flush();
    expect(shown()).toEqual({ left: false, right: true });
    expect(rails()).toEqual({ left: true, right: false });

    fold("right");
    await flush();
    expect(shown()).toEqual({ left: false, right: false });
    expect(rails()).toEqual({ left: true, right: true });

    reopen("right");
    await flush();
    expect(shown()).toEqual({ left: false, right: true });
    expect(rails()).toEqual({ left: true, right: false });
  });

  it("keeps [ and ] folding and opening both drawers (fails when a shortcut only folds, only opens, or toggles the wrong side)", async () => {
    await mountReady();

    await press("[");
    await press("]");
    expect(shown()).toEqual({ left: false, right: false });
    expect(rails()).toEqual({ left: true, right: true });

    await press("[");
    expect(shown()).toEqual({ left: true, right: false });
    await press("]");
    expect(shown()).toEqual({ left: true, right: true });
  });

  it("names the key in the tooltip of each rail button (fails when a rail has no key tooltip)", async () => {
    await mountReady();
    await press("[");
    await press("]");

    const button = (side: Side) =>
      find(`[data-dms-mockup-panel-open="${side}"]`);
    const keys = (side: Side) =>
      button(side)
        ?.closest("[data-tooltip-kbds]")
        ?.getAttribute("data-tooltip-kbds");
    expect(keys("left")).toBe('["["]');
    expect(keys("right")).toBe('["]"]');
    expect(button("left")?.getAttribute("aria-label")).toBe(
      "dms.mockup.edit_panel_open",
    );
    expect(button("right")?.getAttribute("aria-label")).toBe(
      "dms.mockup.inspector_open",
    );
    expect(bandName("left")).toBe("dms.mockup.edit_panel_short");
    expect(bandName("right")).toBe("DMS.MOCKUP.INSPECTOR");
  });

  it("keeps the focus on the rail button through a fold and an unfold, since it is one element in both states (fails when the click swaps the button for another and the focus drops to the page body)", async () => {
    await mountReady();
    const rail = find('[data-dms-mockup-panel-close="left"]');
    rail?.focus();
    expect(document.activeElement).toBe(rail);

    fold("left");
    await flush();
    expect(find('[data-dms-mockup-panel-open="left"]')).toBe(rail);
    expect(document.activeElement).toBe(rail);

    reopen("left");
    await flush();
    expect(find('[data-dms-mockup-panel-close="left"]')).toBe(rail);
    expect(document.activeElement).toBe(rail);
  });

  it("remembers in this browser, for every mockup, which drawer is folded and how wide each is (fails when a reload opens a folded drawer or resets a width)", async () => {
    await mountReady();
    fold("left");
    const edge = find('[data-dms-drawer="right"] [data-dms-drawer-resize]');
    for (const step of [1, 2]) {
      edge?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", detail: step }),
      );
    }
    await flush();
    expect(
      find('[data-dms-drawer="right"] [data-dms-drawer-body]')?.style.width,
    ).toBe("352px");
    defined(viewer).unmount();

    await remount();

    expect(rails()).toEqual({ left: true, right: false });
    expect(
      find('[data-dms-drawer="right"] [data-dms-drawer-body]')?.style.width,
    ).toBe("352px");
    expect(localStorage.getItem("dms-mockup-left-panel-folded")).toBe("true");
    expect(localStorage.getItem("dms-mockup-right-panel-width")).toBe("352");
  });
});

describe("where the drawers show", () => {
  it("draws no panel toggle in the top bar (fails when the icon toggles stay beside the menu button)", async () => {
    await mountReady();
    expect(
      find(
        '[data-dms-mockup-topbar] [aria-label="dms.mockup.edit_panel"], [data-dms-mockup-topbar] [aria-label="dms.mockup.inspector"]',
      ),
    ).toBeNull();
    expect(
      find(
        '[data-menu-item="dms.mockup.edit_panel"], [data-menu-item="dms.mockup.inspector"]',
      ),
    ).toBeNull();
  });

  it("hides both drawers, rails included, in Preview, and shows them as they were once Preview ends (fails when a rail offers a panel the view cannot edit in)", async () => {
    await mountReady();
    fold("left");
    await flush();
    const previewToggle = () => find("[data-dms-mockup-preview-toggle]");

    previewToggle()?.click();
    await flush();
    expect(rails()).toEqual({ left: false, right: false });
    expect(shown()).toEqual({ left: false, right: false });

    previewToggle()?.click();
    await flush();
    expect(rails()).toEqual({ left: true, right: false });
    expect(shown()).toEqual({ left: false, right: true });
  });

  it("floats the history over the canvas and leaves the right drawer to the inspector, folded or open (fails when the history takes the drawer's slot, renames its rail or unfolds it)", async () => {
    await mountReady();
    fold("right");
    await flush();

    find("[data-dms-mockup-history]")?.click();
    await flush();
    const panel = find("[data-dms-mockup-history-panel]");
    expect(panel?.closest("[data-dms-drawer]")).toBeNull();
    expect(panel?.closest(".dms-canvas-container")).not.toBeNull();
    expect(panel?.getAttribute("data-dms-floating-panel")).toBe("right");
    expect(rails()).toEqual({ left: false, right: true });
    expect(
      find('[data-dms-mockup-panel-open="right"]')?.getAttribute("aria-label"),
    ).toBe("dms.mockup.inspector_open");
    expect(bandName("right")).toBe("DMS.MOCKUP.INSPECTOR");

    reopen("right");
    await flush();
    expect(shown().right).toBe(true);
    expect(find("[data-dms-mockup-history-panel]")).not.toBeNull();

    find("[data-dms-floating-panel-close]")?.click();
    await flush();
    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
    expect(shown().right).toBe(true);
  });

  it("keeps a floating panel open on a click on the canvas, and closes it with its ✕ (fails when an outside click closes the panel, which a click on a version's Preview needs open)", async () => {
    await mountReady();
    find("[data-dms-mockup-health]")?.click();
    await flush();

    find("[data-dms-mockup-canvas]")?.click();
    await flush();
    expect(find("[data-dms-mockup-health-panel]")).not.toBeNull();

    find("[data-dms-floating-panel-close]")?.click();
    await flush();
    expect(find("[data-dms-mockup-health-panel]")).toBeNull();
  });

  it("closes the floating panel on Escape before it clears the selection, and clears the selection on the next Escape (fails when Escape clears the selection under an open panel)", async () => {
    await mountReady();
    await defined(viewer).say({ type: "select", path: "block-0" });
    find("[data-dms-mockup-health]")?.click();
    await flush();
    expect(inspectorTitle()).toBe("KpiCard");

    await press("Escape");
    expect(find("[data-dms-mockup-health-panel]")).toBeNull();
    expect(inspectorTitle()).toBe("KpiCard");

    await press("Escape");
    expect(inspectorTitle()).toBe("Orders");
  });

  it("leaves an Escape pressed in a field to the field while a floating panel is open (fails when Escape closes the panel from under the text being typed)", async () => {
    await mountReady();
    find("[data-dms-mockup-health]")?.click();
    await flush();
    const field = document.createElement("input");
    defined(viewer).host.append(field);

    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await flush();

    expect(find("[data-dms-mockup-health-panel]")).not.toBeNull();
    field.remove();
  });

  it("names the selected block on the inspector's rail, in capitals, and the bare inspector once nothing is selected (fails when the rail keeps the bare name over a selection, or the selection's name stays after it is cleared)", async () => {
    await mountReady();
    expect(railName()).toBe("DMS.MOCKUP.INSPECTOR");

    await defined(viewer).say({ type: "select", path: "block-0" });
    expect(railName()).toBe("DMS.MOCKUP.INSPECTOR_NAMED REVENUE");

    await press("Escape");
    expect(railName()).toBe("DMS.MOCKUP.INSPECTOR");
  });

  it("names the page on the inspector's rail while its header is selected (fails when the header selection leaves the bare inspector name)", async () => {
    await mountReady();

    await defined(viewer).say({ type: "select-header" });
    expect(railName()).toBe("DMS.MOCKUP.INSPECTOR_NAMED ORDERS");

    await press("Escape");
    expect(railName()).toBe("DMS.MOCKUP.INSPECTOR");
  });

  it("marks itself as a surface the side panel docks beside (fails when the assistant's panel hides in the Studio)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    const root = defined(find("[data-dms-docks-side-panel]"));
    expect(root.querySelector("[data-dms-mockup-viewer]")).not.toBeNull();
  });
});

describe("the inspector a click or a double-click on the page brings", () => {
  const FONT = {
    family: "Geist",
    size: "14px",
    weight: "600",
    lineHeight: "20px",
    letterSpacing: "normal",
    color: "rgb(0, 0, 0)",
    align: "start",
  };
  const TITLE = {
    value: "Revenue",
    rect: { x: 8, y: 48, width: 120, height: 20 },
    font: FONT,
  };
  const laidOut = (y: number) =>
    defined(viewer).say({
      type: "layout",
      blocks: [{ path: "block-0", rect: { x: 0, y, width: 400, height: 100 } }],
    });
  const inlineText = () => find("[data-dms-mockup-inline-text]");
  const measured = () =>
    defined(viewer).posted.filter((message) => message.type === "measure");

  async function foldedOnBlock(): Promise<void> {
    await mountReady();
    fold("right");
    await flush();
    await defined(viewer).say({ type: "select", path: "block-0" });
    await laidOut(40);
  }

  it("keeps a folded inspector folded when a block is clicked, once or again, and selects it all the same (fails when a click on the page reopens the inspector)", async () => {
    await foldedOnBlock();
    expect(shown().right).toBe(false);
    expect(find("[data-dms-mockup-selection]")).not.toBeNull();

    await defined(viewer).say({ type: "select", path: "block-0" });
    expect(shown().right).toBe(false);
  });

  it("opens a folded inspector on a double-click on a block where no text is (fails when only a double-clicked text opens it)", async () => {
    await foldedOnBlock();

    await defined(viewer).say({ type: "open", path: "block-0" });

    expect(shown().right).toBe(true);
    expect(inlineText()).toBeNull();
  });

  it("opens the inspector first and edits the double-clicked text once the page reports its layout, on the box its block moved to (fails when the field opens before the layout, or where the block was)", async () => {
    await foldedOnBlock();

    await defined(viewer).say({ type: "open", path: "block-0", text: TITLE });
    expect(shown().right).toBe(true);
    expect(inlineText()).toBeNull();
    expect(measured()).toHaveLength(1);

    await laidOut(100);
    expect(inlineText()?.style.top).toBe("108px");
    expect(inlineText()?.style.left).toBe("8px");
  });

  it("edits a double-clicked text at once while the inspector shows, with nothing to wait for (fails when it waits for a layout no change brings)", async () => {
    await mountReady();
    await defined(viewer).say({ type: "select", path: "block-0" });
    await laidOut(40);

    await defined(viewer).say({ type: "open", path: "block-0", text: TITLE });

    expect(inlineText()?.style.top).toBe("48px");
    expect(measured()).toEqual([]);
  });

  it("unfolds a folded inspector on a double-click and leaves the open floating panel as it is (fails when the double-click closes History or Health, or leaves the inspector folded)", async () => {
    await mountReady();
    for (const opener of [
      "[data-dms-mockup-history]",
      "[data-dms-mockup-health]",
    ]) {
      fold("right");
      await flush();
      find(opener)?.click();
      await flush();
      expect(shown().right).toBe(false);

      await defined(viewer).say({ type: "open", path: "block-0" });

      expect(find("[data-dms-floating-panel]")).not.toBeNull();
      expect(shown().right).toBe(true);
    }
  });

  it("still opens a folded inspector on a pick in the Layers list (fails when the Layers pick leaves it folded)", async () => {
    await mountReady();
    fold("right");
    await flush();

    find("[data-dms-mockup-panel-tab=layers]")?.click();
    await flush();
    find('[data-dms-mockup-layer="/pages/0/tree/0"]')?.click();
    await flush();

    expect(shown().right).toBe(true);
  });
});
