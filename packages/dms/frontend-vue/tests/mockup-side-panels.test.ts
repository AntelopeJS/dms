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

describe("side panels of the viewer", () => {
  const shown = () => ({
    left: viewer?.host.querySelector("[data-dms-mockup-edit-panel]") !== null,
    right: viewer?.host.querySelector("[data-dms-mockup-inspector]") !== null,
  });
  const toggle = (side: "left" | "right") =>
    defined(viewer).host.querySelector<HTMLElement>(
      `[data-dms-mockup-panel-toggle="${side}"]`,
    );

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

  it("closes and opens each panel from its icon toggle and from [ and ], the toggle pressed while the panel is open and its tooltip naming the key (fails when a panel cannot close, a toggle does not show its state, or a toggle has no key tooltip)", async () => {
    await mountReady();
    expect(shown()).toEqual({ left: true, right: true });
    expect(toggle("left")?.getAttribute("aria-pressed")).toBe("true");
    expect(toggle("right")?.getAttribute("aria-pressed")).toBe("true");
    expect(
      toggle("left")
        ?.closest("[data-tooltip-kbds]")
        ?.getAttribute("data-tooltip-kbds"),
    ).toBe('["["]');
    expect(
      toggle("right")
        ?.closest("[data-tooltip-kbds]")
        ?.getAttribute("data-tooltip-kbds"),
    ).toBe('["]"]');

    toggle("left")?.click();
    await press("]");
    expect(shown()).toEqual({ left: false, right: false });
    expect(toggle("left")?.getAttribute("aria-pressed")).toBe("false");
    expect(toggle("right")?.getAttribute("aria-pressed")).toBe("false");

    await press("[");
    expect(shown()).toEqual({ left: true, right: false });
  });

  it("draws the two panel toggles left of the menu button, with no panel items left in the menu (fails when the checkboxes stay in the menu or the toggles sit after it)", async () => {
    await mountReady();
    const toggles = defined(viewer).host.querySelectorAll(
      "[data-dms-mockup-panel-toggle]",
    );
    const more = defined(
      defined(viewer).host.querySelector("[data-dms-mockup-more]"),
    );

    expect(toggles).toHaveLength(2);
    for (const item of toggles) {
      expect(
        item.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(
      defined(viewer).host.querySelector(
        '[data-menu-item="dms.mockup.edit_panel"], [data-menu-item="dms.mockup.inspector"]',
      ),
    ).toBeNull();
  });

  it("opens both panels on every load, whatever a visit before left closed (fails when the choice is remembered in this browser)", async () => {
    await mountReady();
    toggle("right")?.click();
    await press("[");
    expect(shown()).toEqual({ left: false, right: false });
    defined(viewer).unmount();

    await mountReady();

    expect(shown()).toEqual({ left: true, right: true });
    expect(localStorage.getItem("dms-mockup-panels")).toBeNull();
  });

  it("reopens the inspector when a block is selected on the page, and again when the block already selected is picked once more (fails when a closed inspector stays closed on a selection)", async () => {
    await mountReady();
    toggle("right")?.click();
    await flush();
    expect(shown().right).toBe(false);

    await defined(viewer).say({ type: "select", path: "block-0" });
    expect(shown().right).toBe(true);

    toggle("right")?.click();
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
