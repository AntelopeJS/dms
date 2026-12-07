// @vitest-environment jsdom
import type { DropdownMenuItem } from "@nuxt/ui";
import { defineComponent, h, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTINGS_ROOT_PAGE_ID } from "../layers/dms-ui/app/entries/utils/mockupSettings";
import { useSidebarState } from "../layers/dms-layout/app/entries/components/layout/sidebarState";
import { FOLD_RAIL_WIDTH, mountFoldedRail } from "./helpers/side-rail";
import {
  flush,
  posted,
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
  document.documentElement.removeAttribute("style");
  vi.unstubAllGlobals();
});

const find = (selector: string) => host.querySelector<HTMLElement>(selector);

const railWidth = () =>
  document.documentElement.style.getPropertyValue("--dms-side-rail-width");

/** Lets the rail observer run, then the head's debounced write to `<html>`. */
async function settleHead(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await new Promise((resolve) => setTimeout(resolve));
}

async function mountSidebar(
  props: Parameters<typeof mountSidebarIn>[1],
): Promise<void> {
  app = await mountSidebarIn(host, props);
}

/** A page `id` of the app's own menu at `/<id>`, as the site layout serves it. */
const appPage = (id: string, displayName: string) => ({
  id,
  fullId: id,
  displayName,
  fullSlug: `/${id}`,
  layoutUrl: `/${id}`,
  childrenOrders: [],
  children: {},
});

/** The app's own menu, its Home at `/home`, not `/`. */
const APP_MENU = {
  id: "root",
  fullId: "",
  displayName: "",
  fullSlug: "",
  childrenOrders: ["home", "orders"],
  children: {
    home: appPage("home", "Dashboard home"),
    orders: appPage("orders", "Live orders"),
  },
};

/** The frame a sketch is drawn in, not the hidden twin it is measured on. */
const sketchFrame = (root: Element) =>
  root.querySelector<HTMLIFrameElement>(
    "iframe[data-dms-preview-sketch-frame]",
  );

describe("the dashboard's sidebar around a mockup", () => {
  it("draws the brand, the widgets, the search and the account, and the mockup's pages as its only menu, none of the app's own entries, a Home at another route than / included, and lets only the mockup's pages and the account menu's trigger act, and reads nothing for itself (fails when an app entry shows, a copied control acts, or each frame reads the module store)", async () => {
    const { readApiData, cleanupFavorites } = stubSidebarRuntime(
      undefined,
      APP_MENU,
    );
    await mountSidebar({ navigation: shopNavigation(false) });

    expect(find("[data-widget]")).not.toBeNull();
    expect(host.querySelector("img")).not.toBeNull();
    expect(host.textContent).not.toContain("Live orders");
    expect(host.textContent).not.toContain("Dashboard home");
    expect(
      reachable(host).map((element) => element.textContent?.trim()),
    ).toEqual([
      "Home",
      "Orders",
      "menu.modules",
      "Viewer",
      "page.settings.appearance.theme_title",
      "page.settings.overview.language",
    ]);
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
    const frame = sketchFrame(widget);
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

  it("keeps its group full width and publishes a module's rail on <html>, from the moment the rail is drawn until it goes, for the viewer below the top bar to keep clear of (fails when the group shrinks, top bar included, or the rail's width never reaches the viewer)", async () => {
    stubSidebarRuntime();
    await mountSidebar({ inMockupLayout: true });
    const group = find("[data-group]");
    await settleHead();
    expect(railWidth()).toBe("0px");

    const { remove } = mountFoldedRail();
    await settleHead();
    expect(railWidth()).toBe(`${FOLD_RAIL_WIDTH}px`);
    expect(group?.getAttribute("class")).toBeNull();
    expect(group?.style.getPropertyValue("--dms-side-rail-width")).toBe("");

    remove();
    await settleHead();
    expect(railWidth()).toBe("0px");
  });
});

/** Nuxt UI's menu with its items drawn in place, open: each a button, disabled as the item says. */
const UDropdownMenu = defineComponent(
  (props: { items: DropdownMenuItem[][] }, { slots, attrs }) =>
    () =>
      h("div", attrs, [
        slots.default?.(),
        ...props.items.flat().map((item) =>
          h(
            "button",
            {
              type: "button",
              "data-menu-item": item.label,
              "data-to": item.to,
              disabled: item.disabled === true,
              onClick: () => item.onSelect?.(new Event("select")),
            },
            item.label,
          ),
        ),
      ]),
  { inheritAttrs: false, props: { items: Array } },
);

const ACCOUNT_ENTRIES = [
  {
    labelKey: "menu.profile",
    icon: "i-ph-user-light",
    to: "/settings/user/profile",
  },
  {
    labelKey: "menu.section.settings",
    icon: "i-ph-gear-light",
    to: "/settings",
  },
  {
    labelKey: "menu.switch_account",
    icon: "i-ph-users-light",
    to: "/auth/accounts",
  },
];

describe("the account menu of the dashboard's sidebar around a mockup", () => {
  async function mountMenu(navigation: boolean): Promise<void> {
    stubSidebarRuntime();
    vi.stubGlobal("ACCOUNT_MENU_ENTRIES", ACCOUNT_ENTRIES);
    await mountSidebar({
      ...(navigation && { navigation: shopNavigation(false) }),
      extraComponents: { UDropdownMenu },
    });
  }

  const item = (label: string) =>
    host.querySelector<HTMLButtonElement>(`[data-menu-item="${label}"]`);

  it("lets only the Settings entry, the theme and the language act, Settings asking the viewer to open the real settings root, and draws every other entry disabled (fails when Settings is inert, another entry acts, or Settings opens a page of the dashboard instead)", async () => {
    await mountMenu(true);

    expect(item("menu.section.settings")?.disabled).toBe(false);
    expect(
      ["menu.profile", "menu.switch_account"].map(
        (label) => item(label)?.disabled,
      ),
    ).toEqual([true, true]);
    expect(
      [...host.querySelectorAll<HTMLButtonElement>("[data-menu-item]")]
        .filter((entry) => !entry.disabled)
        .map((entry) => entry.textContent),
    ).toEqual([
      "menu.section.settings",
      "page.settings.appearance.theme_title",
      "page.settings.overview.language",
    ]);

    expect(item("menu.section.settings")?.dataset.to).toBeUndefined();
    item("menu.section.settings")?.click();

    expect(posted("navigate")).toEqual([
      expect.objectContaining({ id: SETTINGS_ROOT_PAGE_ID }),
    ]);
  });

  it("acts in full in the dashboard: Settings goes to /settings, and nothing is disabled or posted to a viewer (fails when the dashboard's own menu goes inert)", async () => {
    await mountMenu(false);

    expect(host.querySelector("[data-menu-item][disabled]")).toBeNull();
    expect(item("menu.section.settings")?.dataset.to).toBe("/settings");
    item("menu.section.settings")?.click();

    expect(posted("navigate")).toEqual([]);
  });
});

describe("the dashboard's sidebar while its menu loads", () => {
  it("marks the sidebar aria-busy while the app's own menu has not arrived, and clears it once it has (fails when the real sidebar leaves aria-busy off, so a capture is taken before the menu is drawn)", async () => {
    stubSidebarRuntime(undefined, null);
    await mountSidebar({ navigation: shopNavigation(false) });
    expect(
      find("[data-dms-persistent-sidebar]")?.getAttribute("aria-busy"),
    ).toBe("true");

    app?.unmount();
    stubSidebarRuntime();
    await mountSidebar({ navigation: shopNavigation(false) });
    expect(
      find("[data-dms-persistent-sidebar]")?.hasAttribute("aria-busy"),
    ).toBe(false);
  });
});
