// @vitest-environment jsdom
import type { App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSidebarState } from "../layers/dms-layout/app/entries/components/layout/sidebarState";
import { FOLD_RAIL_WIDTH, mountFoldedRail } from "./helpers/side-rail";
import {
  flush,
  shopNavigation,
  stubMenuRuntime,
} from "./helpers/mockup-sidebar";
import {
  mountSidebar as mountSidebarIn,
  probe,
  reachable,
  stubSidebarRuntime,
} from "./helpers/mockup-sidebar-mount";

let app: App | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  stubMenuRuntime();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

const find = (selector: string) => host.querySelector<HTMLElement>(selector);

async function mountSidebar(
  props: Parameters<typeof mountSidebarIn>[1],
): Promise<void> {
  app = await mountSidebarIn(host, props);
}

describe("the dashboard's sidebar around a mockup", () => {
  it("draws the brand, the widgets, the search and the account, the app's own menu first and inert, then the mockup's pages, and lets only the mockup's pages act, and reads nothing for itself (fails when a copied control acts, the app's own pages are missing or act, or each frame reads the module store)", async () => {
    const { readApiData, cleanupFavorites } = stubSidebarRuntime();
    await mountSidebar({ navigation: shopNavigation(false) });

    expect(find("[data-widget]")).not.toBeNull();
    expect(host.querySelector("img")).not.toBeNull();
    const appRow = [...host.querySelectorAll("[inert]")].find((element) =>
      element.textContent?.includes("Live orders"),
    );
    const home = find('[data-dms-preview-page="home"]');
    if (!appRow || !home) throw new Error("no app row or mockup row");
    expect(
      appRow.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      reachable(host).map((element) => element.textContent?.trim()),
    ).toEqual(["Home", "Orders", "menu.modules"]);
    expect(find("aside")?.hasAttribute("data-dms-preview-navigation")).toBe(
      true,
    );
    expect(find("[data-search]")).toBeNull();
    expect(readApiData).not.toHaveBeenCalled();
    expect(cleanupFavorites).not.toHaveBeenCalled();
  });

  it("draws the mockup's widget sketches below the app's widgets, each in a sandboxed frame under its caption (fails when a widget is left out or drawn above the app's)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        widgets: [
          { id: "plan", caption: "Your plan", html: "<p>Pro</p>", height: 120 },
        ],
      },
    });

    const widget = find('[data-dms-preview-sidebar-widget="plan"]');
    const appWidget = find("[data-widget]");
    if (!widget || !appWidget) throw new Error("no widgets");
    expect(
      appWidget.compareDocumentPosition(widget) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(widget.textContent).toContain("Your plan");
    const frame = widget.querySelector("iframe");
    expect(frame?.getAttribute("sandbox")).toBe("");
    expect(frame?.getAttribute("srcdoc")).toContain("<p>Pro</p>");
    expect(frame?.style.height).toBe("120px");
  });

  it("acts in full in the dashboard (fails when the dashboard's own sidebar goes inert)", async () => {
    const { readApiData } = stubSidebarRuntime();
    await mountSidebar({});

    expect(host.querySelector("[inert]")).toBeNull();
    expect(find("[data-widget]")?.closest("[inert]")).toBeNull();
    expect(find("[data-search]")).not.toBeNull();
    expect(readApiData).toHaveBeenCalled();
  });

  it("locks the real sidebar to its rail on the mockup workbench, whatever the dashboard's own state, and never writes that state (fails when a toggle or the persisted state moves it, or the rail grows its labels)", async () => {
    stubSidebarRuntime();
    const dashboard = useSidebarState();
    dashboard.collapsed.value = false;
    dashboard.open.value = true;
    await mountSidebar({ lockedCollapsed: true });

    expect(probe.sidebarModel).toEqual({ collapsed: true, resizable: false });
    probe.collapse(false);
    await flush();
    expect(probe.sidebarModel.collapsed).toBe(true);
    expect(dashboard.collapsed.value).toBe(false);
    expect(find("button.fixed")).toBeNull();
    expect(find("aside")?.className).not.toContain("fixed");
    expect(find("[data-search]")).not.toBeNull();
    expect(host.querySelector("[inert]")).toBeNull();
    expect(host.textContent).not.toContain("Live orders");
  });

  it("folds and unfolds the dashboard's own sidebar as before (fails when the lock leaks into the dashboard)", async () => {
    stubSidebarRuntime();
    const dashboard = useSidebarState();
    dashboard.collapsed.value = false;
    dashboard.open.value = false;
    await mountSidebar({});

    expect(probe.sidebarModel.collapsed).toBe(false);
    probe.collapse(true);
    await flush();
    expect(dashboard.collapsed.value).toBe(true);
    expect(probe.sidebarModel.collapsed).toBe(true);
  });

  it("draws no app sidebar beside the viewer, which fills the screen, in a group that keeps no size of its own and still docks the assistant's panel (fails when the layout draws the dashboard's sidebar again, loses the viewer's page region, or the group persists sizes or stops docking the side panel)", async () => {
    stubSidebarRuntime();
    await mountSidebar({ inMockupLayout: true });

    expect(find("aside")).toBeNull();
    expect(probe.groupPersists).toBe(false);
    expect(find("main [data-viewer]")).not.toBeNull();
    expect(find("main[data-dms-page-content]")).not.toBeNull();
    expect(find("[data-group][data-dms-docks-side-panel]")).not.toBeNull();
  });

  it("stops its group short of the assistant's folded bar, from the moment the bar is drawn until it goes, so the bar and the docked panel stay above the viewer (fails when the workbench covers the assistant)", async () => {
    stubSidebarRuntime();
    await mountSidebar({ inMockupLayout: true });
    const group = find("[data-group]");
    expect(group?.hasAttribute("data-dms-docks-side-panel")).toBe(true);
    expect(group?.style.getPropertyValue("--dms-side-rail-width")).toBe("");

    const { remove } = mountFoldedRail();
    await flush();
    expect(group?.style.getPropertyValue("--dms-side-rail-width")).toBe(
      `${FOLD_RAIL_WIDTH}px`,
    );
    expect(group?.className).toContain("end-[var(--dms-side-rail-width,0px)]");
    expect(group?.className).toContain(
      "lg:end-[calc(min(var(--dms-side-panel-width,0px),60vw)+var(--dms-side-rail-width,0px))]",
    );

    remove();
    await flush();
    expect(group?.style.getPropertyValue("--dms-side-rail-width")).toBe("");
  });
});
