import { useHead } from "@unhead/vue";
import { createHead } from "@unhead/vue/client";
import {
  computed,
  createApp,
  defineComponent,
  h,
  provide,
  reactive,
  ref,
  shallowRef,
  type App,
  type Component,
} from "vue";
import { vi } from "vitest";
import {
  applyMenuRouteState,
  translateMenuItems,
} from "../../layers/dms-core/app/utils/menu";
import MockupLayout from "../../layers/dms-layout/app/custom-layouts/MockupLayout.vue";
import DashboardSidebar from "../../layers/dms-layout/app/entries/components/layout/DashboardSidebar";
import type { SidebarWidget } from "../../layers/dms-layout/app/composables/useSidebarWidgets";
import type { PreviewNavigation } from "../../layers/dms-ui/app/entries/utils/blockPreview";
import { flush, registerMenu } from "./mockup-sidebar";

/** An entry of the app's own menu as the site layout serves it, and its children. */
interface MenuNode {
  id: string;
  fullId: string;
  displayName: string;
  fullSlug: string;
  layoutUrl?: string;
  childrenOrders: string[];
  children: Record<string, MenuNode>;
}

/** The app's own menu as the site layout serves it: one page. */
const SITE_LAYOUT_TREE: MenuNode = {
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

export function stubSidebarRuntime(
  widgets: SidebarWidget[] = [{ id: "demo", component: "DemoWidget" }],
  menuTree: MenuNode | null = SITE_LAYOUT_TREE,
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
    provide,
    useHead,
    useDmsCookie: <T>(_key: string, options: { default: () => T }) =>
      ref(options.default()),
    useSiteLayout: () => ({
      siteLayout: ref({}),
      siteLayoutTree: ref(menuTree),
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
    useForcedColorMode: () => ref(undefined),
    useForcedColorModeReason: () => ref(undefined),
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

/** What the stubbed sidebar and group last drew, and the control that folds the sidebar. */
export const probe = {
  sidebarModel: { collapsed: false, resizable: false },
  groupPersists: true,
  collapse: (_collapsed: boolean): void => {},
};

/** Mounts the dashboard's sidebar, or the mockup workbench's layout, in `host`, and answers the app. */
export async function mountSidebar(
  host: HTMLElement,
  props: {
    navigation?: PreviewNavigation;
    lockedCollapsed?: boolean;
    inMockupLayout?: boolean;
    extraComponents?: Record<string, Component>;
  },
): Promise<App> {
  const app = createApp({
    render: () =>
      props.inMockupLayout
        ? h(MockupLayout, null, () => h("p", { "data-viewer": "" }, "Viewer"))
        : h(DashboardSidebar, {
            navigation: props.navigation,
            lockedCollapsed: props.lockedCollapsed,
          }),
  });
  registerMenu(app);
  app.use(createHead());
  app.component(
    "UDashboardGroup",
    defineComponent({
      inheritAttrs: false,
      props: { persistent: { type: Boolean, default: true } },
      setup: (groupProps, { slots, attrs }) => {
        probe.groupPersists = groupProps.persistent;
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
        probe.collapse = (collapsed) => emit("update:collapsed", collapsed);
        return () => {
          probe.sidebarModel = {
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
  app.component(
    "DmsCollapsedMenuItem",
    defineComponent({ render: () => h("div", { "data-rail-item": "" }) }),
  );
  app.mount(host);
  await flush();
  return app;
}

/** The links and buttons in `host` that a pointer or the keyboard can reach. */
export function reachable(host: HTMLElement): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>("a, button")].filter(
    (element) =>
      element.closest("[inert]") === null &&
      !(element instanceof HTMLButtonElement && element.disabled),
  );
}
