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

let viewer: MountedViewer | undefined;

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

const shown = () => ({
  left: viewer?.host.querySelector("[data-dms-mockup-edit-panel]") !== null,
  right: viewer?.host.querySelector("[data-dms-mockup-inspector]") !== null,
});
const handle = (side: "left" | "right") =>
  defined(viewer).host.querySelector<HTMLElement>(
    `[data-dms-mockup-panel-handle="${side}"]`,
  );
const close = (side: "left" | "right") =>
  defined(viewer).host.querySelector<HTMLElement>(
    `[data-dms-mockup-panel-close="${side}"]`,
  );
const handles = () => ({
  left: handle("left") !== null,
  right: handle("right") !== null,
});

function press(key: string): Promise<void> {
  window.dispatchEvent(new KeyboardEvent("keydown", { key }));
  return flush();
}

async function mountReady(): Promise<void> {
  stubMockupRuntime();
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
}

describe("side panels of the viewer", () => {
  it("opens both panels on every load with no handle, and the X of each panel closes it and shows its handle (fails when a panel starts closed, a handle shows over an open panel, or an X leaves its panel open)", async () => {
    await mountReady();
    expect(shown()).toEqual({ left: true, right: true });
    expect(handles()).toEqual({ left: false, right: false });

    close("left")?.click();
    await flush();
    expect(shown()).toEqual({ left: false, right: true });
    expect(handles()).toEqual({ left: true, right: false });

    close("right")?.click();
    await flush();
    expect(shown()).toEqual({ left: false, right: false });
    expect(handles()).toEqual({ left: true, right: true });
  });

  it("opens a panel from its handle, which then goes away, and leaves the other panel as it was (fails when a handle toggles the wrong side, or stays after its panel opens)", async () => {
    await mountReady();
    close("left")?.click();
    close("right")?.click();
    await flush();

    handle("right")?.click();
    await flush();
    expect(shown()).toEqual({ left: false, right: true });
    expect(handles()).toEqual({ left: true, right: false });

    handle("left")?.click();
    await flush();
    expect(shown()).toEqual({ left: true, right: true });
    expect(handles()).toEqual({ left: false, right: false });
  });

  it("keeps [ and ] toggling both panels, whether the handle shows or not (fails when a shortcut only closes, only opens, or is dropped with the top bar toggle)", async () => {
    await mountReady();

    await press("[");
    await press("]");
    expect(shown()).toEqual({ left: false, right: false });
    expect(handles()).toEqual({ left: true, right: true });

    await press("[");
    expect(shown()).toEqual({ left: true, right: false });
    await press("]");
    expect(shown()).toEqual({ left: true, right: true });
  });

  it("names the key in the tooltip of each handle (fails when a handle has no key tooltip)", async () => {
    await mountReady();
    await press("[");
    await press("]");

    const keys = (side: "left" | "right") =>
      handle(side)
        ?.closest("[data-tooltip-kbds]")
        ?.getAttribute("data-tooltip-kbds");
    expect(keys("left")).toBe('["["]');
    expect(keys("right")).toBe('["]"]');
    expect(handle("left")?.getAttribute("aria-label")).toBe(
      "dms.mockup.edit_panel",
    );
    expect(handle("right")?.getAttribute("aria-label")).toBe(
      "dms.mockup.inspector",
    );
  });
});

describe("where the panel controls live", () => {
  it("draws no panel toggle in the top bar (fails when the icon toggles stay beside the menu button)", async () => {
    await mountReady();
    expect(
      defined(viewer).host.querySelector(
        '[data-dms-mockup-topbar] [aria-label="dms.mockup.edit_panel"], [data-dms-mockup-topbar] [aria-label="dms.mockup.inspector"]',
      ),
    ).toBeNull();
    expect(
      defined(viewer).host.querySelector(
        '[data-menu-item="dms.mockup.edit_panel"], [data-menu-item="dms.mockup.inspector"]',
      ),
    ).toBeNull();
  });

  it("hides both handles in Preview, where no panel can open, and shows them again once Preview ends (fails when a handle offers a panel the view cannot edit in)", async () => {
    await mountReady();
    close("left")?.click();
    close("right")?.click();
    await flush();
    const previewToggle = () =>
      defined(viewer).host.querySelector<HTMLElement>(
        "[data-dms-mockup-preview-toggle]",
      );

    previewToggle()?.click();
    await flush();
    expect(handles()).toEqual({ left: false, right: false });

    previewToggle()?.click();
    await flush();
    expect(handles()).toEqual({ left: true, right: true });
  });

  it("hands the focus to the canvas when a handle or an X is clicked, since the button unmounts (fails when the focus drops to the page body)", async () => {
    await mountReady();
    const canvas = defined(viewer).host.querySelector(
      "[data-dms-mockup-canvas]",
    );

    close("left")?.click();
    await flush();
    expect(document.activeElement).toBe(canvas);

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    handle("left")?.click();
    await flush();
    expect(document.activeElement).toBe(canvas);
  });

  it("shows no right handle while the history panel is open, and shows it again once it closes (fails when the handle opens the inspector under the history)", async () => {
    await mountReady();
    close("right")?.click();
    await flush();
    expect(handles().right).toBe(true);

    defined(viewer)
      .host.querySelector<HTMLElement>("[data-dms-mockup-history]")
      ?.click();
    await flush();
    expect(
      defined(viewer).host.querySelector("[data-dms-mockup-history-panel]"),
    ).not.toBeNull();
    expect(handles().right).toBe(false);

    defined(viewer)
      .host.querySelector<HTMLElement>("[data-dms-mockup-history-close]")
      ?.click();
    await flush();
    expect(handles().right).toBe(true);
  });

  it("opens both panels on every load, whatever a visit before left closed (fails when the choice is remembered in this browser)", async () => {
    await mountReady();
    close("right")?.click();
    await press("[");
    expect(shown()).toEqual({ left: false, right: false });
    defined(viewer).unmount();

    await mountReady();

    expect(shown()).toEqual({ left: true, right: true });
    expect(handles()).toEqual({ left: false, right: false });
    expect(localStorage.getItem("dms-mockup-panels")).toBeNull();
  });

  it("reopens the inspector when a block is selected on the page, and again when the block already selected is picked once more (fails when a closed inspector stays closed on a selection)", async () => {
    await mountReady();
    close("right")?.click();
    await flush();
    expect(shown().right).toBe(false);

    await defined(viewer).say({ type: "select", path: "block-0" });
    expect(shown().right).toBe(true);

    close("right")?.click();
    await flush();
    expect(shown().right).toBe(false);

    await defined(viewer).say({ type: "select", path: "block-0" });
    expect(shown().right).toBe(true);
  });

  it("marks itself as a surface the side panel docks beside (fails when the assistant's panel hides on /mockup)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    const root = defined(viewer).host.querySelector<HTMLElement>(
      "[data-dms-docks-side-panel]",
    );
    expect(root?.querySelector("[data-dms-mockup-viewer]")).not.toBeNull();
  });
});
