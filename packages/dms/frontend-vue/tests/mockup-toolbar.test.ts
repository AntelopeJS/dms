// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import { defined } from "./helpers/defined";
import {
  flush,
  mockupPage,
  mockupSpec,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const { measure, camera } = overviewDriver(() => viewer);

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const pressed = (selector: string) =>
  find(selector)?.getAttribute("aria-pressed");
const level = () =>
  Number.parseInt(find("[data-dms-canvas-zoom-level]")?.textContent ?? "", 10);

async function click(selector: string): Promise<void> {
  defined(find(selector)).click();
  await flush();
}

async function saved(): Promise<void> {
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
}

/** Renames the mockup through the title's menu, the edit the toolbar's undo and redo then walk back and forth. */
async function rename(title: string): Promise<void> {
  await click("[data-dms-mockup-title-edit]");
  const input = defined(find("[data-dms-mockup-title-input]"));
  if (!(input instanceof HTMLInputElement)) throw new Error("no title input");
  input.value = title;
  input.dispatchEvent(new Event("input"));
  await flush();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await saved();
}

/** Lets the observer of the `<html>` class tell the viewer the dashboard changed its color mode. */
async function colorModeApplied(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await flush();
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
});

async function mountBuilder(): Promise<void> {
  runtime = stubMockupRuntime({
    spec: { ...mockupSpec(), title: "Order desk" },
  });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState({ title: "Order desk" }));
  await viewer.say({ type: "ready" });
}

describe("the toolbar of a page in builder mode", () => {
  it("floats once, centered at the bottom of the canvas inside the canvas margins, with every control of the design in its groups (fails when the toolbar is drawn twice, sits in a corner, or lacks a control)", async () => {
    await mountBuilder();

    const toolbars = viewer.host.querySelectorAll("[data-dms-canvas-toolbar]");
    expect(toolbars).toHaveLength(1);
    const placed = defined(toolbars[0]?.parentElement);
    for (const centered of [
      "absolute",
      "bottom-4",
      "inset-x-4",
      "flex",
      "justify-center",
    ])
      expect(placed.classList.contains(centered)).toBe(true);
    for (const control of [
      "canvas-tool-pointer",
      "canvas-tool-hand",
      "canvas-undo",
      "canvas-redo",
      "mockup-comment",
      "mockup-theme",
      "canvas-zoom-out",
      "canvas-zoom-level",
      "canvas-zoom-in",
      "canvas-fit",
    ]) {
      expect(
        toolbars[0]?.querySelector(`[data-dms-${control}]`),
        control,
      ).not.toBeNull();
    }
    expect(toolbars[0]?.getAttribute("data-dms-mockup-zoom-scope")).toBe(
      "page",
    );
    expect(find("[data-dms-mockup-topbar] [data-dms-canvas-undo]")).toBeNull();
    expect(
      find("[data-dms-mockup-topbar] [data-dms-mockup-comment]"),
    ).toBeNull();
  });

  it("undoes and redoes the last edit of the spec, and is off while there is nothing to undo or redo (fails when the buttons are wired to nothing, or stay on with an empty history)", async () => {
    await mountBuilder();
    expect(find("[data-dms-canvas-undo]")?.hasAttribute("disabled")).toBe(true);
    expect(find("[data-dms-canvas-redo]")?.hasAttribute("disabled")).toBe(true);

    await rename("Sales hub");
    expect(runtime.file.spec.title).toBe("Sales hub");
    expect(find("[data-dms-canvas-undo]")?.hasAttribute("disabled")).toBe(
      false,
    );

    await click("[data-dms-canvas-undo]");
    await saved();
    expect(runtime.file.spec.title).toBe("Order desk");
    expect(find("[data-dms-canvas-redo]")?.hasAttribute("disabled")).toBe(
      false,
    );

    await click("[data-dms-canvas-redo]");
    await saved();
    expect(runtime.file.spec.title).toBe("Sales hub");
  });

  it("arms the Comment tool, which the page's banner confirms, and a second click puts it away (fails when the button does not arm the tool, or cannot turn it off)", async () => {
    await mountBuilder();
    expect(pressed("[data-dms-mockup-comment]")).toBe("false");

    await click("[data-dms-mockup-comment]");
    expect(pressed("[data-dms-mockup-comment]")).toBe("true");
    expect(find('[data-dms-mockup-banner="comment"]')).not.toBeNull();

    await click("[data-dms-mockup-comment]");
    expect(pressed("[data-dms-mockup-comment]")).toBe("false");
    expect(find('[data-dms-mockup-banner="comment"]')).toBeNull();
  });

  it("switches the dashboard's color mode, and has the open page drawn again in the other theme (fails when the button changes nothing, or the frame keeps the theme it was first drawn in)", async () => {
    runtime = stubMockupRuntime();
    viewer = await mountViewer();
    const unthemed = { ...mockupPage(), options: { locale: "fr" } };
    await viewer.publish("state", mockupState({ pages: [unthemed] }));
    await viewer.say({ type: "ready" });
    const themeOf = () => rendered(viewer.posted).at(-1)?.theme;
    expect(themeOf()).toBe("light");
    expect(pressed("[data-dms-mockup-theme]")).toBe("false");

    await click("[data-dms-mockup-theme]");
    await colorModeApplied();

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(pressed("[data-dms-mockup-theme]")).toBe("true");
    expect(themeOf()).toBe("dark");

    await click("[data-dms-mockup-theme]");
    await colorModeApplied();

    expect(pressed("[data-dms-mockup-theme]")).toBe("false");
    expect(themeOf()).toBe("light");
  });
});

describe("the shared controls of the toolbar on a page", () => {
  it("holds Comment and the color mode between the history and the zoom, where the view's own controls go (fails when the slot's controls move to an end of the toolbar, or one is dropped)", async () => {
    await mountBuilder();

    const order = [
      ...defined(find("[data-dms-canvas-toolbar]")).querySelectorAll("button"),
    ].map((button) =>
      [...button.attributes]
        .map((attribute) => attribute.name)
        .find((name) => /^data-dms-(?:canvas|mockup)-/.test(name)),
    );

    expect(order).toEqual([
      "data-dms-canvas-tool-pointer",
      "data-dms-canvas-tool-hand",
      "data-dms-canvas-undo",
      "data-dms-canvas-redo",
      "data-dms-mockup-comment",
      "data-dms-mockup-theme",
      "data-dms-canvas-zoom-out",
      "data-dms-canvas-zoom-level",
      "data-dms-canvas-zoom-in",
      "data-dms-canvas-fit",
    ]);
  });

  it("resets the zoom to 100% from its level, and names the key of it (fails when the level is a label, or resets the other view's zoom)", async () => {
    await mountBuilder();
    const before = level();

    await click("[data-dms-canvas-zoom-out]");
    expect(level()).toBeLessThan(before);
    await click("[data-dms-canvas-zoom-level]");

    expect(level()).toBe(100);
    expect(
      find("[data-dms-canvas-zoom-level]")
        ?.closest("[data-tooltip]")
        ?.getAttribute("data-tooltip-kbds"),
    ).toBe('["Shift","0"]');
  });

  it("undoes on the key for it and redoes on the same key with Shift, as the buttons do (fails when the keys are not wired to the history the buttons walk)", async () => {
    await mountBuilder();
    await rename("Sales hub");
    expect(runtime.file.spec.title).toBe("Sales hub");

    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true }),
    );
    await saved();
    expect(runtime.file.spec.title).toBe("Order desk");

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "z",
        metaKey: true,
        shiftKey: true,
        bubbles: true,
      }),
    );
    await saved();
    expect(runtime.file.spec.title).toBe("Sales hub");
  });
});

describe("the toolbar of the explorer", () => {
  const HOME = { name: "demo" };

  async function mountExplorer(): Promise<void> {
    ({ viewer, runtime } = await mountOverviewViewer(3, [], HOME));
    await measure();
  }

  it("is the same toolbar, in the same place, wired to the Overview's zoom (fails when the explorer has no toolbar or its own)", async () => {
    await mountExplorer();

    expect(
      viewer.host.querySelectorAll("[data-dms-canvas-toolbar]"),
    ).toHaveLength(1);
    expect(
      find("[data-dms-canvas-toolbar]")?.getAttribute(
        "data-dms-mockup-zoom-scope",
      ),
    ).toBe("overview");
    expect(
      find("[data-dms-canvas-toolbar]")?.parentElement?.classList.contains(
        "bottom-4",
      ),
    ).toBe(true);
  });

  it("zooms the Overview in and out by a step, and fit brings every page back in view (fails when the buttons zoom the hidden page, or fit keeps the chosen zoom)", async () => {
    await mountExplorer();
    await click("[data-dms-canvas-fit]");
    const fitted = level();

    await click("[data-dms-canvas-zoom-in]");
    expect(level()).toBeGreaterThan(fitted);

    await click("[data-dms-canvas-zoom-out]");
    expect(level()).toBe(fitted);

    await click("[data-dms-canvas-zoom-out]");
    expect(level()).toBeLessThan(fitted);

    await click("[data-dms-canvas-fit]");
    expect(level()).toBe(fitted);
  });

  it("resets the Overview's zoom to 100% from its level (fails when the level resets the page's zoom, or the Overview's stays where it was)", async () => {
    await mountExplorer();
    expect(level()).not.toBe(100);

    await click("[data-dms-canvas-zoom-level]");

    expect(level()).toBe(100);
    expect(camera().zoom).toBe(1);
  });

  it("has nothing to undo or redo in the Overview, and arms the Comment tool on its pages (fails when undo is on over a mockup nobody edits, or the Overview cannot be commented on)", async () => {
    await mountExplorer();

    expect(find("[data-dms-canvas-undo]")?.hasAttribute("disabled")).toBe(true);
    expect(find("[data-dms-canvas-redo]")?.hasAttribute("disabled")).toBe(true);

    await click("[data-dms-mockup-comment]");

    expect(pressed("[data-dms-mockup-comment]")).toBe("true");
    expect(find('[data-dms-mockup-banner="comment"]')).not.toBeNull();
  });

  it("switches the dashboard's color mode from the Overview too (fails when the toolbar's theme button is wired to the open page alone)", async () => {
    await mountExplorer();

    await click("[data-dms-mockup-theme]");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(pressed("[data-dms-mockup-theme]")).toBe("true");
  });
});
