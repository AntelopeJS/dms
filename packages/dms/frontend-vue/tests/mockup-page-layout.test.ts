// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  onMounted,
  provide,
  ref,
  toRef,
  useTemplateRef,
  watch,
  type App,
  type FunctionalComponent,
  type Ref,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PreviewPageHeader from "../layers/dms-layout/app/entries/components/layout/PreviewPageHeader";
import {
  previewHeader,
  previewNavigation,
  previewPageLayout,
} from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  previewFrameOf,
  type PreviewBlockTypes,
  type PreviewHeader,
  type PreviewNavigation,
  type PreviewOutboundMessage,
  type PreviewPageLayout,
  type PreviewRenderMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { mockupPageRender } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { useRealDataEngine } from "./fixtures/dataEngine";
import { stubDmsState } from "./helpers/dms-state-stub";

const FILL_KEY = "fill-height";
const sidebarState = new Map<string, Ref<unknown>>();

const BLOCK_TYPES: PreviewBlockTypes = {
  Probe: { componentName: "dms-probe" },
};

const HEADER: PreviewHeader = { title: "Counter", icon: "i-ph-storefront" };

const NAVIGATION: PreviewNavigation = {
  title: "Shop",
  sections: [{ items: [{ id: "counter", label: "Counter" }] }],
  active: "counter",
};

const parentWindow = {
  postMessage: vi.fn<(message: PreviewOutboundMessage) => void>(),
};
let app: App | undefined;
let host: HTMLElement;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const Probe: FunctionalComponent = () =>
  h("div", { "data-probe": "" }, "Revenue");

const UIcon: FunctionalComponent<{ name?: string }> = (props) =>
  h("i", { "data-icon": props.name });
UIcon.props = ["name"];

const UButton: FunctionalComponent = (_, { attrs, slots }) =>
  h("button", { ...attrs, type: "button" }, slots.default?.());

const UDashboardGroup = defineComponent({
  render() {
    return h("div", { "data-group": "" }, this.$slots.default?.());
  },
});

/** Shows whether the layout around it asked the page to fill its frame. */
const FillProbe = defineComponent({
  setup() {
    const fill = inject<Ref<boolean>>(FILL_KEY, ref(false));
    return () => h("output", String(fill.value));
  },
});

function stubRuntime(): void {
  for (const [name, value] of Object.entries({
    computed,
    onMounted,
    provide,
    ref,
    toRef,
    useTemplateRef,
    watch,
  })) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal("useI18n", () => ({
    t: String,
    locale: ref("en"),
    locales: ref([]),
    setLocale: vi.fn(),
  }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDmsRoute", () => ({ path: "/settings", query: {} }));
  vi.stubGlobal("useSiteLayout", () => ({
    siteLayoutTree: ref({ fullId: "", children: {}, childrenOrders: [] }),
  }));
  vi.stubGlobal("defineShortcuts", () => {});
  vi.stubGlobal("useConfirm", () => ({ confirm: vi.fn(async () => true) }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
  vi.stubGlobal("resolveDmsComponent", (name: string) =>
    name === "DmsPreviewPageHeader"
      ? PreviewPageHeader
      : name === "dms-probe"
        ? Probe
        : undefined,
  );
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  stubDmsState(sidebarState);
  vi.stubGlobal("PAGE_FILL_HEIGHT_CLASSES", {
    region: "region",
    column: "flex min-h-0 flex-1 flex-col",
  });
  vi.stubGlobal("providePageFillHeight", (fill: Ref<boolean>) =>
    provide(FILL_KEY, fill),
  );
  vi.stubGlobal("useDmsUserSession", () => ({ loggedIn: ref(true) }));
  vi.stubGlobal("useUserLanguage", () => ({ changeLanguage: vi.fn() }));
  vi.stubGlobal("useUniqueLocales", () => ({ uniqueLocales: ref([]) }));
  vi.stubGlobal("useFooterLinks", () => ({ links: ref([]) }));
  vi.stubGlobal("useDmsAppConfig", () => ({ branding: {} }));
}

function install(target: App): void {
  target.component("UIcon", UIcon);
  target.component("UButton", UButton);
  target.component("UDashboardGroup", UDashboardGroup);
  target.component("DmsAppLogo", { render: () => h("img", { alt: "logo" }) });
  target.component("USelect", { render: () => h("select") });
}

function postRender(state: Omit<PreviewRenderMessage, "channel" | "type">) {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { channel: PREVIEW_CHANNEL, type: "render", ...state },
      source: window.parent,
    }),
  );
}

async function mountPreview(
  pageLayout?: PreviewPageLayout,
  tree = [{ type: "Probe" }, { type: "Probe" }],
): Promise<void> {
  const { default: BlockPreview } =
    await import("../layers/dms-ui/app/components/block-preview/BlockPreview.vue");
  const { default: RecursiveComponent } =
    await import("../layers/dms-ui/app/components/RecursiveComponent.vue");
  app = createApp(BlockPreview, { embed: true, blockTypes: BLOCK_TYPES });
  app.component("DmsRecursiveComponent", RecursiveComponent);
  install(app);
  app.mount(host);
  postRender({
    tree,
    header: HEADER,
    navigation: NAVIGATION,
    ...(pageLayout && { pageLayout }),
  });
  await nextTick();
  await nextTick();
}

async function mountLayout(
  pageLayout?: PreviewPageLayout,
  navigation?: PreviewNavigation,
): Promise<void> {
  const { default: PreviewLayout } =
    await import("../layers/dms-layout/app/custom-layouts/PreviewLayout.vue");
  previewNavigation.value = navigation;
  previewHeader.value = HEADER;
  previewPageLayout.value = pageLayout;
  app = createApp(() =>
    h(PreviewLayout, null, {
      default: () => h("section", { "data-page": "" }, [h(FillProbe)]),
    }),
  );
  install(app);
  app.mount(host);
  await nextTick();
}

beforeEach(() => {
  useRealDataEngine();
  stubRuntime();
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  parentWindow.postMessage.mockClear();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  previewHeader.value = undefined;
  previewNavigation.value = undefined;
  previewPageLayout.value = undefined;
  sidebarState.clear();
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  vi.unstubAllGlobals();
});

describe("the frame a page's layout draws", () => {
  it("is the dashboard frame, header and full width, without a layout or with DefaultLayout's", () => {
    const dashboard = {
      dashboard: true,
      header: true,
      fullWidth: true,
      settings: false,
      fillHeight: false,
      brand: false,
      footer: false,
    };
    expect(previewFrameOf(undefined)).toEqual(dashboard);
    expect(previewFrameOf({ type: "default" })).toEqual(dashboard);
  });

  it("keeps a form page and a settings page in a column, beside the settings navigation for the latter", () => {
    expect(previewFrameOf({ type: "form-page" })).toMatchObject({
      dashboard: true,
      fullWidth: false,
      settings: false,
    });
    expect(previewFrameOf({ type: "settings" })).toMatchObject({
      dashboard: true,
      fullWidth: false,
      settings: true,
    });
  });

  it("has no sidebar, top bar or page header in the empty layout, and its logo and footer unless the options leave them out", () => {
    expect(previewFrameOf({ type: "empty" })).toMatchObject({
      dashboard: false,
      header: false,
      brand: true,
      footer: true,
    });
    expect(
      previewFrameOf({
        type: "empty",
        options: { hideBrand: true, hideFooter: true, fillHeight: true },
      }),
    ).toMatchObject({ brand: false, footer: false, fillHeight: true });
  });

  it("follows the dashboard layouts' options", () => {
    expect(
      previewFrameOf({
        type: "default",
        options: { fullWidth: false, hideHeader: true, fillHeight: true },
      }),
    ).toMatchObject({ fullWidth: false, header: false, fillHeight: true });
  });
});

describe("the layout a render carries", () => {
  it("is sent with the page that names one, and left out of one that names none (fails when the viewer drops it)", () => {
    const page = {
      id: "counter",
      title: "Counter",
      place: { kind: "app" as const },
      options: {},
      tree: [],
      paths: {},
    };
    const layout: PreviewPageLayout = {
      type: "empty",
      options: { hideFooter: true },
    };
    expect(
      mockupPageRender({ ...page, layout }, [], NAVIGATION).pageLayout,
    ).toEqual(layout);
    expect(mockupPageRender(page, [], NAVIGATION)).not.toHaveProperty(
      "pageLayout",
    );
  });

  it("is refused when it names no layout or an option that is not a boolean a layout takes (fails when the guard skips the options)", () => {
    const render = (pageLayout: JsonValue) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        pageLayout,
      });
    expect(render({ type: "empty" })).toBeDefined();
    expect(render({ type: "kiosk" })).toBeUndefined();
    expect(render({ type: "empty", options: { hideFooter: "yes" } })).toBe(
      undefined,
    );
    expect(render({ type: "empty", options: { sticky: true } })).toBe(
      undefined,
    );
  });

  it("is read from the mockup state the server sends, and a page with a broken one refuses the state", () => {
    const state = (layout: JsonValue) => ({
      name: "shop",
      revision: 1,
      issues: [],
      pages: [
        {
          id: "counter",
          title: "Counter",
          place: { kind: "app" },
          options: {},
          tree: [],
          paths: {},
          links: [],
          layout,
        },
      ],
    });
    expect(
      parseMockupState(state({ type: "empty" }))?.pages[0]?.layout,
    ).toEqual({ type: "empty" });
    expect(parseMockupState(state("empty"))).toBeUndefined();
  });
});

describe("a page drawn in its layout", () => {
  it("has no page header in the empty layout, nor with hideHeader, and keeps it otherwise (fails when the header ignores the layout)", async () => {
    await mountPreview({ type: "empty" });
    expect(host.querySelector("[data-dms-preview-header]")).toBeNull();
    expect(host.querySelectorAll("[data-probe]")).toHaveLength(2);
    app?.unmount();

    await mountPreview({ type: "form-page", options: { hideHeader: true } });
    expect(host.querySelector("[data-dms-preview-header]")).toBeNull();
    app?.unmount();

    await mountPreview({ type: "settings" });
    expect(host.querySelector("[data-dms-preview-header]")).not.toBeNull();
  });

  it("lets its last block take the height left when the layout fills its frame (fails when fillHeight is not drawn)", async () => {
    await mountPreview({ type: "empty", options: { fillHeight: true } });
    const blocks = [...host.querySelectorAll("[data-dms-preview-block]")];
    expect(blocks.map((block) => block.classList.contains("flex-1"))).toEqual([
      false,
      true,
    ]);
    expect(
      host.querySelector(".dms-page-stack")?.classList.contains("flex-1"),
    ).toBe(true);
  });

  it("grows with its blocks without fillHeight", async () => {
    await mountPreview({ type: "empty" });
    expect(host.querySelector(".flex-1")).toBeNull();
  });
});

describe("the preview's layout around a page", () => {
  it("draws no sidebar and no top bar in the empty layout, though the render carries the mockup's navigation, but the logo and the theme toggle, inert (fails when the dashboard frame is drawn around a full-screen page)", async () => {
    await mountLayout(
      { type: "empty", options: { hideFooter: true } },
      NAVIGATION,
    );
    expect(host.querySelector("[data-dms-preview-navigation]")).toBeNull();
    expect(host.querySelector("aside")).toBeNull();
    expect(host.querySelector("[data-page]")).not.toBeNull();

    const brand = host.querySelector("[data-dms-preview-brand]");
    expect(brand?.querySelector("img[alt=logo]")).not.toBeNull();
    expect(
      brand?.querySelector('button[aria-label="empty_layout.theme_toggle"]'),
    ).not.toBeNull();
    expect(brand?.hasAttribute("inert")).toBe(true);
  });

  it("draws the empty layout's own glow, theme toggle and logo (fails when the preview's brand differs from the layout's)", async () => {
    const { default: EmptyLayout } =
      await import("../layers/dms-layout/app/custom-layouts/EmptyLayout.vue");
    vi.stubGlobal("useColorModePreference", () => ref("light"));
    app = createApp(() => h(EmptyLayout));
    install(app);
    app.mount(host);
    const layoutBrand = [...host.querySelectorAll(":scope > div > *")]
      .filter((element) => element.matches(":not(main, main ~ *)"))
      .map((element) => element.outerHTML)
      .join("");
    app.unmount();
    host.replaceChildren();

    await mountLayout({ type: "empty" });
    const brand = host
      .querySelector("[data-dms-preview-brand]")
      ?.cloneNode(true);
    if (!(brand instanceof Element))
      throw new Error("the preview drew no brand");
    expect(brand.hasAttribute("inert")).toBe(true);
    brand.removeAttribute("inert");
    brand.removeAttribute("data-dms-preview-brand");
    expect(brand.outerHTML).toBe(layoutBrand);
  });

  it("draws the footer under the page, inert, so its language switcher changes nobody's language", async () => {
    await mountLayout({ type: "empty", options: { hideBrand: true } });
    const footer = host.querySelector("footer");
    if (!footer) throw new Error("the empty layout drew no footer");
    expect(footer.querySelector("select")).not.toBeNull();
    expect(footer.closest("[inert]")).not.toBeNull();
    expect(host.querySelector("img[alt=logo]")).toBeNull();
  });

  it("leaves out the logo and the footer the empty layout's options hide", async () => {
    await mountLayout({
      type: "empty",
      options: { hideBrand: true, hideFooter: true },
    });
    expect(host.querySelector("img[alt=logo]")).toBeNull();
    expect(host.querySelector("button")).toBeNull();
    expect(
      host.querySelector("[data-dms-preview-brand] [aria-hidden=true]"),
    ).not.toBeNull();
    expect(host.querySelector("footer")).toBeNull();
    expect(host.querySelector("[data-page]")).not.toBeNull();
  });

  it("draws none of the empty layout's chrome around a page of the dashboard frame", async () => {
    await mountLayout({ type: "form-page" });
    expect(host.querySelector("[data-dms-preview-brand]")).toBeNull();
    expect(host.querySelector("footer")).toBeNull();
  });

  it("tells the page to fill its frame only when the layout says so", async () => {
    await mountLayout({
      type: "empty",
      options: { hideBrand: true, hideFooter: true, fillHeight: true },
    });
    expect(host.querySelector("output")?.textContent).toBe("true");
    app?.unmount();
    await mountLayout({ type: "default" });
    expect(host.querySelector("output")?.textContent).toBe("false");
  });

  it("draws the settings navigation of the real settings shell, inert, beside the page (fails when the preview leaves its navigation live, or the shell makes every navigation inert)", async () => {
    const settingsNav = () =>
      host.querySelector('nav[aria-label="page.settings.title"]');

    await mountLayout({ type: "settings" });
    expect(settingsNav()?.hasAttribute("inert")).toBe(true);
    expect(
      settingsNav()?.nextElementSibling?.querySelector("[data-page]"),
    ).not.toBeNull();
    app?.unmount();

    const { default: SettingsShell } =
      await import("../layers/dms-layout/app/entries/components/pages/settings/shell/SettingsShell");
    app = createApp(() => h(SettingsShell));
    install(app);
    app.mount(host);
    expect(settingsNav()?.hasAttribute("inert")).toBe(false);
  });

  it("keeps the page mounted when its layout changes, so its blocks are not drawn again from scratch (fails when each layout draws its own slot)", async () => {
    await mountLayout();
    const page = host.querySelector("[data-page]");
    previewPageLayout.value = {
      type: "empty",
      options: { hideBrand: true, hideFooter: true },
    };
    await nextTick();
    expect(host.querySelector("[data-page]")).toBe(page);
    previewPageLayout.value = { type: "form-page" };
    await nextTick();
    expect(host.querySelector("[data-page]")).toBe(page);
    previewPageLayout.value = { type: "settings" };
    await nextTick();
    expect(host.querySelector("[data-page]")).toBe(page);
    previewPageLayout.value = { type: "default" };
    await nextTick();
    expect(host.querySelector("[data-page]")).toBe(page);
  });
});
