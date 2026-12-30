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
  type VNode,
} from "vue";
import { vi } from "vitest";
import PreviewPageHeader from "../../layers/dms-layout/app/entries/components/layout/PreviewPageHeader";
import {
  previewHeader,
  previewNavigation,
  previewPadding,
  previewPageLayout,
} from "../../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  PREVIEW_CHANNEL,
  type PreviewBlockTypes,
  type PreviewHeader,
  type PreviewNavigation,
  type PreviewOutboundMessage,
  type PreviewPageLayout,
  type PreviewRenderMessage,
} from "../../layers/dms-ui/app/entries/utils/blockPreview";
import { useRealDataEngine } from "../fixtures/dataEngine";
import { stubDmsState } from "./dms-state-stub";
import { FakeResizeObserver } from "./preview-frame";

export const FILL_KEY = "fill-height";
const sidebarState = new Map<string, Ref<unknown>>();

const BLOCK_TYPES: PreviewBlockTypes = {
  Probe: { componentName: "dms-probe" },
};

const HEADER: PreviewHeader = { title: "Counter", icon: "i-ph-storefront" };

export const NAVIGATION: PreviewNavigation = {
  title: "Shop",
  sections: [{ items: [{ id: "counter", label: "Counter" }] }],
  active: "counter",
};

export const parentWindow = {
  postMessage: vi.fn<(message: PreviewOutboundMessage) => void>(),
};
let app: App | undefined;
let host: HTMLElement;

export function previewHost(): HTMLElement {
  return host;
}

export function mountInPreview(render: () => VNode): void {
  app = createApp(render);
  install(app);
  app.mount(host);
}

export function unmountPreview(): void {
  app?.unmount();
  app = undefined;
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
  vi.stubGlobal("useColorModePreference", () => ref("light"));
  vi.stubGlobal("useForcedColorMode", () => ref(undefined));
  vi.stubGlobal("useForcedColorModeReason", () => ref(undefined));
}

export function install(target: App): void {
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

export async function mountPreview(
  pageLayout?: PreviewPageLayout,
  tree = [{ type: "Probe" }, { type: "Probe" }],
): Promise<void> {
  const { default: BlockPreview } =
    await import("../../layers/dms-ui/app/components/block-preview/BlockPreview.vue");
  const { default: RecursiveComponent } =
    await import("../../layers/dms-ui/app/components/RecursiveComponent.vue");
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

export async function mountLayout(
  pageLayout?: PreviewPageLayout,
  navigation?: PreviewNavigation,
): Promise<void> {
  const { default: PreviewLayout } =
    await import("../../layers/dms-layout/app/custom-layouts/PreviewLayout.vue");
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

export function setUpPreview(): void {
  useRealDataEngine();
  stubRuntime();
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  parentWindow.postMessage.mockClear();
  host = document.createElement("div");
  document.body.append(host);
}

export function tearDownPreview(): void {
  unmountPreview();
  host.remove();
  previewHeader.value = undefined;
  previewNavigation.value = undefined;
  previewPageLayout.value = undefined;
  previewPadding.value = undefined;
  sidebarState.clear();
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  vi.unstubAllGlobals();
}
