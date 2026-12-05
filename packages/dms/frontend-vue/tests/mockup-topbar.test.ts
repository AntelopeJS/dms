// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import { MENU_ITEM, menuItem } from "./helpers/mockup-menu";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountOverviewViewer } from "./helpers/mockup-overview";

let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const items = () =>
  [
    ...viewer.host.querySelectorAll(
      "[data-menu-item]:not([data-dms-mockup-title-edit])",
    ),
  ].map((item) => item.getAttribute("data-menu-item"));
const checked = (label: Parameters<typeof menuItem>[1]) =>
  menuItem(viewer.host, label)?.getAttribute("aria-checked");

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the top bar", () => {
  async function mountBuilder(): Promise<void> {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    await viewer.say({ type: "ready" });
  }

  it("holds the way back and the title on the left, the Pages / Database / Components / Design system switch in the middle, and Preview, Export PDF, Build it and the menu on the right, with no undo, redo or comment (fails when a control stays in its old place or the switch is not centered)", async () => {
    await mountBuilder();
    const bar = defined(find("[data-dms-mockup-topbar]"));
    const [left, middle, right] = [...bar.children];

    expect(left?.querySelector("[data-dms-mockup-back]")).not.toBeNull();
    expect(left?.querySelector("[data-dms-mockup-title-menu]")).not.toBeNull();
    expect(left?.querySelector("[data-dms-mockup-health]")).not.toBeNull();
    expect(middle?.hasAttribute("data-dms-mockup-view")).toBe(true);
    expect(
      [...(middle?.querySelectorAll('[role="radio"]') ?? [])].map((segment) =>
        segment.getAttribute("aria-label"),
      ),
    ).toEqual([
      "dms.mockup.view_pages",
      "dms.mockup.view_database",
      "dms.mockup.mode_components",
      "dms.mockup.mode_design",
    ]);
    for (const control of ["preview-toggle", "export-pdf", "build", "more"]) {
      expect(
        right?.querySelector(`[data-dms-mockup-${control}]`),
        control,
      ).not.toBeNull();
    }
    for (const control of ["undo", "redo", "comment"]) {
      expect(
        bar.querySelector(`[data-dms-mockup-${control}]`),
        control,
      ).toBeNull();
    }
  });

  it("lists History, Real data, the two widths, the shortcuts and the two panels in the menu on a page, Real data off and disabled for a page that reads no live route (fails when an item is missing, or Real data acts for a mockup with none)", async () => {
    await mountBuilder();

    expect(items()).toEqual([
      MENU_ITEM.history,
      MENU_ITEM.realData,
      MENU_ITEM.designEdits,
      MENU_ITEM.desktop,
      MENU_ITEM.mobile,
      MENU_ITEM.shortcuts,
      MENU_ITEM.editPanel,
      MENU_ITEM.inspector,
    ]);
    const realData = defined(menuItem(viewer.host, MENU_ITEM.realData));
    expect(realData.hasAttribute("disabled")).toBe(true);
    expect(realData.getAttribute("aria-checked")).toBe("false");
  });

  it("marks the width of the frame on its menu item, and moves the frame to the other width on a pick (fails when the width is not marked, or a pick leaves the frame as it was)", async () => {
    await mountBuilder();
    expect(checked(MENU_ITEM.desktop)).toBe("true");
    expect(checked(MENU_ITEM.mobile)).toBe("false");
    expect(viewer.iframe.style.width).toBe("1280px");

    defined(menuItem(viewer.host, MENU_ITEM.mobile)).click();
    await flush();

    expect(viewer.iframe.style.width).toBe("390px");
    expect(checked(MENU_ITEM.mobile)).toBe("true");
    expect(checked(MENU_ITEM.desktop)).toBe("false");

    defined(menuItem(viewer.host, MENU_ITEM.desktop)).click();
    await flush();

    expect(viewer.iframe.style.width).toBe("1280px");
  });

  it("marks each open panel on its menu item, and closes and reopens it on a pick (fails when a panel's state is not shown, or a pick does nothing)", async () => {
    await mountBuilder();
    expect(checked(MENU_ITEM.editPanel)).toBe("true");
    expect(checked(MENU_ITEM.inspector)).toBe("true");

    defined(menuItem(viewer.host, MENU_ITEM.inspector)).click();
    await flush();

    expect(find("[data-dms-mockup-inspector]")).toBeNull();
    expect(checked(MENU_ITEM.inspector)).toBe("false");
    expect(find("[data-dms-mockup-edit-panel]")).not.toBeNull();

    defined(menuItem(viewer.host, MENU_ITEM.inspector)).click();
    await flush();

    expect(find("[data-dms-mockup-inspector]")).not.toBeNull();
  });

  it("opens the shortcuts sheet from the menu (fails when the item is dropped with the old button)", async () => {
    await mountBuilder();
    expect(find('[role="dialog"]')).toBeNull();

    defined(menuItem(viewer.host, MENU_ITEM.shortcuts)).click();
    await flush();

    expect(find('[role="dialog"]')).not.toBeNull();
  });
});

describe("the top bar over the Overview", () => {
  it("has no Preview and no width, and its panel items are off, since no page is on screen to preview, size or edit (fails when the Overview offers a page's tools)", async () => {
    ({ viewer } = await mountOverviewViewer(3, [], { name: "demo" }));

    expect(find("[data-dms-mockup-preview-toggle]")).toBeNull();
    expect(items()).toEqual([
      MENU_ITEM.history,
      MENU_ITEM.realData,
      MENU_ITEM.designEdits,
      MENU_ITEM.shortcuts,
      MENU_ITEM.editPanel,
      MENU_ITEM.inspector,
    ]);
    expect(
      menuItem(viewer.host, MENU_ITEM.editPanel)?.hasAttribute("disabled"),
    ).toBe(true);
    expect(
      menuItem(viewer.host, MENU_ITEM.inspector)?.hasAttribute("disabled"),
    ).toBe(true);
  });
});
