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

  it("is what the mockup workbench's layout draws beside the viewer, in a group that keeps no size of its own (fails when the layout leaves the sidebar unlocked or out, or the group persists sizes)", async () => {
    stubSidebarRuntime();
    await mountSidebar({ inMockupLayout: true });

    expect(sidebarModel.collapsed).toBe(true);
    expect(groupPersists).toBe(false);
    expect(find("main [data-viewer]")).not.toBeNull();
    expect(find("main[data-dms-page-content]")).not.toBeNull();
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

describe("the dashboard's sidebar around a mockup with modules", () => {
  it("draws each module as a root under the mockup's sections, its pages acting like the mockup's own (fails when a module is left out of the real sidebar or its rows are inert)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [
          {
            id: "fleet",
            title: "Fleet",
            icon: "i-ph-truck",
            sections: [
              {
                items: [
                  { id: "vehicles", label: "Vehicles", icon: "i-ph-truck" },
                ],
              },
            ],
          },
        ],
      },
    });

    expect(find('[data-dms-preview-module="fleet"]')?.textContent).toContain(
      "Fleet",
    );
    expect(reachable().map((element) => element.textContent?.trim())).toEqual([
      "Home",
      "Orders",
      "Vehicles",
    ]);
    const orders = find('[data-dms-preview-page="orders"]');
    const vehicles = find('[data-dms-preview-page="vehicles"]');
    if (!orders || !vehicles) throw new Error("no rows");
    expect(
      orders.compareDocumentPosition(vehicles) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("the dashboard's sidebar around a mockup in SaaS mode", () => {
  it("draws the mockup's workspace switcher above the search in SaaS mode, in place of dms-saas's own widget, and keeps the app's other widgets and the switcher reachable (fails when two switchers draw, another widget goes, the switcher is inert or none draws)", async () => {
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
        workspace: {
          tenants: [{ id: "acme", name: "Acme" }],
          active: "acme",
          hidden: [],
        },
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

  it("draws dms-saas's own widget and no mockup switcher outside SaaS mode (fails when the mockup hides the real widget in single-tenant mode)", async () => {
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
});
