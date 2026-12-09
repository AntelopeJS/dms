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
    expect(bandName("right")).toBe("dms.mockup.inspector");
  });

  it("hands the focus to the button that takes the place of the one clicked, since it unmounts (fails when the focus drops to the page body)", async () => {
    await mountReady();

    fold("left");
    await flush();
    expect(document.activeElement).toBe(
      find('[data-dms-mockup-panel-open="left"]'),
    );

    reopen("left");
    await flush();
    expect(document.activeElement).toBe(
      find('[data-dms-mockup-panel-close="left"]'),
    );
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
    expect(find('[data-dms-drawer="right"]')?.style.width).toBe("352px");
    defined(viewer).unmount();

    await remount();

    expect(rails()).toEqual({ left: true, right: false });
    expect(find('[data-dms-drawer="right"]')?.style.width).toBe("352px");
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

  it("shows the history in the right drawer, opening it when folded, and gives the drawer back to the inspector once the history closes (fails when the history opens under a rail or keeps the inspector away)", async () => {
    await mountReady();
    fold("right");
    await flush();

    find("[data-dms-mockup-history]")?.click();
    await flush();
    expect(
      find('[data-dms-drawer="right"] [data-dms-mockup-history-panel]'),
    ).not.toBeNull();
    expect(rails().right).toBe(false);

    fold("right");
    await flush();
    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
    expect(
      find('[data-dms-mockup-panel-open="right"]')?.getAttribute("aria-label"),
    ).toBe("dms.mockup.history_open");
    expect(bandName("right")).toBe("dms.mockup.history");

    reopen("right");
    await flush();
    find("[data-dms-mockup-history-close]")?.click();
    await flush();
    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
    expect(shown().right).toBe(true);
  });

  it("reopens the inspector when a block is selected on the page, and again when the block already selected is picked once more (fails when a folded inspector stays folded on a selection)", async () => {
    await mountReady();
    fold("right");
    await flush();
    expect(shown().right).toBe(false);

    await defined(viewer).say({ type: "select", path: "block-0" });
    expect(shown().right).toBe(true);

    fold("right");
    await flush();
    expect(shown().right).toBe(false);

    await defined(viewer).say({ type: "select", path: "block-0" });
    expect(shown().right).toBe(true);
  });

  it("marks itself as a surface the side panel docks beside (fails when the assistant's panel hides on /mockup)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    const root = find("[data-dms-docks-side-panel]");
    expect(root?.querySelector("[data-dms-mockup-viewer]")).not.toBeNull();
  });
});
