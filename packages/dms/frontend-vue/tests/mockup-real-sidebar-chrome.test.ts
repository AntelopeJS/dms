// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  reactive,
  ref,
  shallowRef,
  type App,
  type Component,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyMenuRouteState,
  translateMenuItems,
} from "../layers/dms-core/app/utils/menu";
import MockupLayout from "../layers/dms-layout/app/custom-layouts/MockupLayout.vue";
import DashboardSidebar from "../layers/dms-layout/app/entries/components/layout/DashboardSidebar";
import { useSidebarState } from "../layers/dms-layout/app/entries/components/layout/sidebarState";
import type { PreviewNavigation } from "../layers/dms-ui/app/entries/utils/blockPreview";
import { FOLD_RAIL_WIDTH, mountFoldedRail } from "./helpers/side-rail";
import {
  flush,
  posted,
  registerMenu,
  shopNavigation,
  stubMenuRuntime,
} from "./helpers/mockup-sidebar";

let app: App | undefined;
let host: HTMLDivElement;
let sidebarModel = { collapsed: false, resizable: false };
let groupPersists = true;
let collapse: (collapsed: boolean) => void = () => {};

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

/** The app's own menu as the site layout serves it: one page. */
const SITE_LAYOUT_TREE = {
  id: "root",
  fullId: "",
  displayName: "",
  fullSlug: "",
  childrenOrders: ["orders"],
  children: {
    orders: {
      id: "orders",
      fullId: "orders",
      displayName: "Live orders",
      fullSlug: "/orders",
      layoutUrl: "/orders",
      childrenOrders: [],
      children: {},
    },
  },
};

const DemoWidget = defineComponent({
  render: () => h("button", { type: "button", "data-widget": "" }, "Widget"),
});

function stubSidebarRuntime(
  widgets = [{ id: "demo", component: "DemoWidget" }],
) {
  const readApiData = vi.fn(() => ({
    data: ref(null),
    error: ref(null),
    pending: ref(false),
    status: ref("success"),
  }));
  const cleanupFavorites = vi.fn();
  Object.entries({
    useApiData: readApiData,
    useAuthFetch: () => ({ $authFetch: vi.fn() }),
    useApiErrorPresenter: () => ({ resolveError: vi.fn() }),
    useDmsAppConfig: () => ({}),
    useDmsRoute: () => reactive({ path: "/dms-preview", query: {} }),
    isDmsHydrating: () => false,
    useDmsUserSession: () => ({ loggedIn: ref(true) }),
    shallowRef,
    useDmsCookie: <T>(_key: string, options: { default: () => T }) =>
      ref(options.default()),
    useSiteLayout: () => ({
      siteLayout: ref({}),
      siteLayoutTree: ref(SITE_LAYOUT_TREE),
      findMatchingRoute: () => null,
      findMatchingRouteOrCategory: () => null,
    }),
    useFavoritePages: () => ({
      cleanupInvalidFavorites: cleanupFavorites,
      sortedFavorites: ref([]),
    }),
    useIsOwner: () => ref(true),
    useCurrentModule: () => computed(() => null),
    useSidebarWidgets: () => ({
      widgets: ref(widgets),
    }),
    useHomepage: () => "/",
    useCurrentUser: () => ({ user: ref({ name: "Viewer" }) }),
    useLogout: () => ({ logout: vi.fn() }),
    useColorModePreference: () => ref("light"),
    useUniqueLocales: () => ({ uniqueLocales: ref([]) }),
    useUserLanguage: () => ({ changeLanguage: vi.fn() }),
    useFileReadUrls: () => ({
      getUrl: () => undefined,
      resolve: async () => {},
    }),
    useModulesListing: () => ({ modules: ref([]) }),
    SETTINGS_ROUTE: "/settings",
    ACCOUNT_MENU_ENTRIES: [],
    DEFAULT_PAGE_ICON: "i-ph-file",
    collectOpenItemIds: () => [],
    translateMenuItems,
    applyMenuRouteState,
  }).forEach(([key, value]) => vi.stubGlobal(key, value));
  return { readApiData, cleanupFavorites };
}

/** Draws a popover's trigger and its content in place, open or not. */
const UPopover = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h("div", attrs, [slots.default?.(), slots.content?.()]),
});

const PassThrough = (tag: string) =>
  defineComponent({
    inheritAttrs: false,
    setup:
      (_, { attrs, slots }) =>
      () =>
        h(
          tag,
          { ...attrs, type: tag === "button" ? "button" : undefined },
          slots.default?.(),
        ),
  });

const find = (selector: string) => host.querySelector<HTMLElement>(selector);

async function mountSidebar(props: {
  navigation?: PreviewNavigation;
  lockedCollapsed?: boolean;
  inMockupLayout?: boolean;
  extraComponents?: Record<string, Component>;
}): Promise<void> {
  app = createApp({
    render: () =>
      props.inMockupLayout
        ? h(MockupLayout, null, () => h("p", { "data-viewer": "" }, "Viewer"))
        : h(DashboardSidebar, {
            navigation: props.navigation,
            lockedCollapsed: props.lockedCollapsed,
          }),
  });
  registerMenu(app);
  app.component(
    "UDashboardGroup",
    defineComponent({
      inheritAttrs: false,
      props: { persistent: { type: Boolean, default: true } },
      setup: (groupProps, { slots, attrs }) => {
        groupPersists = groupProps.persistent;
        return () =>
          h("div", { ...attrs, "data-group": "" }, slots.default?.());
      },
    }),
  );
  app.component(
    "UDashboardSidebar",
    defineComponent({
      inheritAttrs: false,
      props: { collapsed: Boolean, resizable: Boolean },
      emits: ["update:collapsed"],
      setup: (modelProps, { slots, attrs, emit }) => {
        collapse = (collapsed) => emit("update:collapsed", collapsed);
        return () => {
          sidebarModel = {
            collapsed: modelProps.collapsed,
            resizable: modelProps.resizable,
          };
          return h("aside", attrs, [
            slots.header?.({ collapsed: false }),
            slots.default?.({ collapsed: false }),
            slots.footer?.({ collapsed: false }),
          ]);
        };
      },
    }),
  );
  app.component("DmsLink", PassThrough("a"));
  app.component("UColorModeImage", PassThrough("img"));
  app.component("UDashboardSearchButton", PassThrough("button"));
  app.component("DemoWidget", DemoWidget);
  app.component("UPopover", UPopover);
  for (const [name, component] of Object.entries(props.extraComponents ?? {})) {
    app.component(name, component);
  }
  app.component("UAvatar", PassThrough("span"));
  app.component(
    "DmsDashboardSearch",
    defineComponent({ render: () => h("div", { "data-search": "" }) }),
  );
  app.mount(host);
  await flush();
}

/** The links and buttons a pointer or the keyboard can reach. */
function reachable(): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>("a, button")].filter(
    (element) =>
      element.closest("[inert]") === null &&
      !(element instanceof HTMLButtonElement && element.disabled),
  );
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
    expect(reachable().map((element) => element.textContent?.trim())).toEqual([
      "Home",
      "Orders",
      "menu.modules",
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

    expect(sidebarModel).toEqual({ collapsed: true, resizable: false });
    collapse(false);
    await flush();
    expect(sidebarModel.collapsed).toBe(true);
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

    expect(sidebarModel.collapsed).toBe(false);
    collapse(true);
    await flush();
    expect(dashboard.collapsed.value).toBe(true);
    expect(sidebarModel.collapsed).toBe(true);
  });

  it("draws no app sidebar beside the viewer, which fills the screen, in a group that keeps no size of its own and still docks the assistant's panel (fails when the layout draws the dashboard's sidebar again, loses the viewer's page region, or the group persists sizes or stops docking the side panel)", async () => {
    stubSidebarRuntime();
    await mountSidebar({ inMockupLayout: true });

    expect(find("aside")).toBeNull();
    expect(groupPersists).toBe(false);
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

const FLEET_CARD = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  pages: [{ id: "vehicles", label: "Vehicles", ownerOnly: true }],
  settings: [],
  widgets: [],
};
const MAILING_CARD = {
  id: "mailing",
  title: "Mailing",
  icon: "i-ph-envelope-simple",
  package: "@antelopejs/dms-mailing",
  pages: [],
  settings: [],
  widgets: [],
};

describe("the dashboard's sidebar around a mockup with modules", () => {
  it("counts the installed modules on a live Modules button, which opens the module store, and leaves the app's own menu to the mockup's pages (fails when the badge counts nothing, the button is inert or a module root is drawn under the menu)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [FLEET_CARD, MAILING_CARD],
      },
    });

    const button = find("[data-dms-preview-modules]");
    expect(button?.closest("[inert]")).toBeNull();
    expect(button?.textContent).toContain("menu.modules");
    expect(button?.textContent).toContain("2");
    expect(find("[data-dms-preview-module]")).toBeNull();
    button?.click();
    expect(posted("modules")).toHaveLength(1);
  });

  it("lights the Modules button while the store is open and counts none for a mockup with no module (fails when the button is lit on a page, or an empty count shows a badge)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [FLEET_CARD],
        store: true,
      },
    });
    const lit = find("[data-dms-preview-modules]");
    expect(lit?.getAttribute("aria-current")).toBe("page");
    app?.unmount();
    app = undefined;

    await mountSidebar({ navigation: shopNavigation(false) });
    expect(find("[data-dms-preview-modules]")?.textContent).toBe(
      "menu.modules",
    );
    expect(
      find("[data-dms-preview-modules]")?.getAttribute("aria-current"),
    ).toBeNull();
  });

  it("draws the sidebar as inside the module of the current page: the module's header and pages, a Back entry to the store, and no app menu, no matter which module (fails when the app's pages stay beside a module's, Back is inert, or the header is hardcoded)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [FLEET_CARD, MAILING_CARD],
        module: {
          id: "fleet",
          title: "Fleet",
          icon: "i-ph-truck",
          items: [{ id: "vehicles", label: "Vehicles", icon: "i-ph-truck" }],
        },
        active: "vehicles",
      },
    });

    expect(find('[data-dms-preview-module="fleet"]')?.textContent).toContain(
      "Fleet",
    );
    expect(host.textContent).not.toContain("Live orders");
    expect(find('[data-dms-preview-page="orders"]')).toBeNull();
    expect(reachable().map((element) => element.textContent?.trim())).toEqual([
      "Vehicles",
      "menu.back",
      "menu.modules 2",
    ]);
    find("[data-dms-preview-back]")?.click();
    expect(posted("modules")).toHaveLength(1);
  });
});

describe("the dashboard's sidebar around a mockup with module widgets", () => {
  const SWITCHER = {
    id: "saas:workspace-switcher",
    kind: "workspace-switcher",
    position: "above-search",
  } as const;
  const WORKSPACE = {
    tenants: [{ id: "acme", name: "Acme" }],
    active: "acme",
    hidden: [],
  };

  it("draws a module's workspace switcher above the search in place of the app's widget with the same id, and keeps the app's other widgets and the switcher reachable (fails when two switchers draw, another widget goes, the switcher is inert or none draws)", async () => {
    stubSidebarRuntime([
      { id: "saas:workspace-switcher", component: "SaasWidget" },
      { id: "demo", component: "DemoWidget" },
    ]);
    const SaasWidget = defineComponent({
      render: () => h("button", { type: "button", "data-saas-widget": "" }),
    });
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        moduleWidgets: [SWITCHER],
        workspace: WORKSPACE,
      },
      extraComponents: { SaasWidget },
    });

    const switcher = find("[data-dms-mockup-workspace-trigger]");
    expect(switcher).not.toBeNull();
    expect(switcher?.closest("[inert]")).toBeNull();
    expect(find("[data-saas-widget]")).toBeNull();
    expect(find("[data-widget]")).not.toBeNull();
    const position =
      switcher?.compareDocumentPosition(find("[data-widget]") ?? host) ?? 0;
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("draws the app's own widget and no mockup switcher while no module brings one (fails when the mockup hides a real widget it does not replace)", async () => {
    stubSidebarRuntime([
      { id: "saas:workspace-switcher", component: "SaasWidget" },
    ]);
    const SaasWidget = defineComponent({
      render: () => h("button", { type: "button", "data-saas-widget": "" }),
    });
    await mountSidebar({
      navigation: shopNavigation(false),
      extraComponents: { SaasWidget },
    });

    expect(find("[data-saas-widget]")).not.toBeNull();
    expect(find("[data-dms-mockup-workspace-trigger]")).toBeNull();
  });

  it("hides the app's widget of a module widget's id whatever the id is, and draws a sketch widget where it asks, below the search (fails when only the saas widget id is replaced, or a sketch is dropped)", async () => {
    stubSidebarRuntime([
      { id: "fleet:gauge", component: "DemoWidget" },
      { id: "demo", component: "DemoWidget" },
    ]);
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        moduleWidgets: [
          {
            id: "fleet:gauge",
            kind: "sketch",
            position: "below-search",
            sketch: {
              html: "<p>Vans out: 3</p>",
              height: 90,
              caption: "Gauge",
            },
          },
        ],
      },
    });

    expect(host.querySelectorAll("[data-widget]")).toHaveLength(1);
    const gauge = find('[data-dms-preview-module-widget="fleet:gauge"]');
    expect(gauge?.querySelector("iframe")?.getAttribute("srcdoc")).toContain(
      "Vans out: 3",
    );
    expect(gauge?.textContent).toContain("Gauge");
  });

  it("draws nothing for a workspace switcher while the mockup has no workspace (fails when an empty switcher draws)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: { ...shopNavigation(false), moduleWidgets: [SWITCHER] },
    });

    expect(find("[data-dms-preview-module-widget]")).toBeNull();
  });
});
