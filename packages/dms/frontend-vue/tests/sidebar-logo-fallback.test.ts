// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
  type App,
} from "vue";
import { freshDmsState, sharedDmsCookie } from "./state-stub";
import { stubModuleReads } from "./helpers/installed-modules-runtime";
import {
  applyMenuRouteState,
  translateMenuItems,
} from "../layers/dms-core/app/utils/menu";
import Sidebar from "../layers/dms-layout/app/entries/components/layout/DashboardSidebar";

const route = reactive({ path: "/settings", query: {} });
let app: App | undefined;
let host: HTMLDivElement;

const config = reactive({
  branding: {
    logo: {
      alt: "Helio",
      default: { light: "/brand/full-light.svg", dark: "/brand/full-dark.svg" },
      collapsed: { light: "/brand/icon.svg", dark: "/brand/icon.svg" },
    },
  },
});

/** Stands in for Nuxt UI's colour-mode image: one image, which keeps the alt and the listeners the sidebar gives it. */
const ColorModeImage = defineComponent({
  props: { light: String, dark: String },
  setup: (props) => () => h("img", { src: props.light }),
});

function installRuntime() {
  Object.entries({
    computed,
    ref,
    watch,
    onMounted,
    onBeforeUnmount,
  }).forEach(([key, value]) => vi.stubGlobal(key, value));
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, params?: { name?: string }) =>
      params?.name ? `${key}:${params.name}` : key,
    locale: ref("en"),
  }));
  stubModuleReads();
  vi.stubGlobal("useDmsAppConfig", () => config);
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (value: string) => value,
  }));
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useDmsState", freshDmsState);
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("useDmsCookie", sharedDmsCookie(new Map()));
  vi.stubGlobal("useSiteLayout", () => ({
    siteLayout: ref({}),
    siteLayoutTree: ref(),
    findMatchingRoute: () => null,
    findMatchingRouteOrCategory: () => null,
  }));
  vi.stubGlobal("useFavoritePages", () => ({
    cleanupInvalidFavorites: vi.fn(),
    sortedFavorites: ref([]),
  }));
  vi.stubGlobal("useIsOwner", () => ref(true));
  vi.stubGlobal("useCurrentModule", () => computed(() => null));
  vi.stubGlobal("useSidebarWidgets", () => ({ widgets: ref([]) }));
  vi.stubGlobal("useHomepage", () => "/settings");
  vi.stubGlobal("collectOpenItemIds", () => []);
  vi.stubGlobal("translateMenuItems", translateMenuItems);
  vi.stubGlobal("applyMenuRouteState", applyMenuRouteState);
}

function mountSidebar(lockedCollapsed: boolean): void {
  app = createSSRApp(Sidebar, { lockedCollapsed });
  app.component(
    "UDashboardSidebar",
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h("aside", slots.header?.({ collapsed: false })),
    }),
  );
  app.component("UColorModeImage", ColorModeImage);
  app.component(
    "DmsLink",
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h("a", slots.default?.()),
    }),
  );
  for (const name of [
    "DmsNavigationMenu",
    "DmsDashboardSearch",
    "DmsSidebarUserMenu",
  ])
    app.component(name, defineComponent({ render: () => null }));
  app.mount(host);
}

const logo = () => host.querySelector("img");
const brand = () =>
  host.querySelector("[data-dms-sidebar-brand-name]")?.textContent?.trim();

beforeEach(() => {
  host = document.createElement("div");
  config.branding.logo.default = {
    light: "/brand/full-light.svg",
    dark: "/brand/full-dark.svg",
  };
  installRuntime();
});
afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

describe("the sidebar's logo", () => {
  it("shows the brand's name as text when the logo cannot load, not the alt sentence of the broken image (fails when the sidebar keeps the image)", async () => {
    mountSidebar(false);
    const image = logo();
    expect(image?.getAttribute("alt")).toBe(
      "navigation.goToBrandHomepage:Helio",
    );

    image?.dispatchEvent(new Event("error"));
    await nextTick();

    expect(logo()).toBeNull();
    expect(brand()).toBe("Helio");
    expect(host.querySelector("a")?.getAttribute("aria-label")).toBe(
      "navigation.goToBrandHomepage:Helio",
    );
  });

  it("draws the logo again once the app names another, which a replacement of the file does (fails when a failed logo hides every later one)", async () => {
    mountSidebar(false);
    logo()?.dispatchEvent(new Event("error"));
    await nextTick();
    expect(logo()).toBeNull();

    config.branding.logo.default = {
      light: "/brand/new-light.svg",
      dark: "/brand/new-dark.svg",
    };
    await nextTick();

    expect(logo()?.getAttribute("src")).toBe("/brand/new-light.svg");
    expect(brand()).toBeUndefined();
  });

  it("names the brand by its first letter in the folded rail (fails when the whole name overflows the rail)", async () => {
    mountSidebar(true);
    logo()?.dispatchEvent(new Event("error"));
    await nextTick();

    expect(brand()).toBe("H");
  });
});
