// @vitest-environment jsdom
import { icons as phosphor } from "@iconify-json/ph";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  onMounted,
  provide,
  ref,
  toRef,
  type App,
} from "vue";
import ErrorPage from "../layers/dms-layout/app/error.vue";
import {
  PAGE_FILL_HEIGHT_CLASSES,
  providePageFillHeight,
} from "../layers/dms-layout/app/composables/layout/usePageFillHeight";
import {
  HTTP_FORBIDDEN,
  HTTP_NOT_FOUND,
  HTTP_SERVICE_UNAVAILABLE,
  HTTP_UNAUTHORIZED,
} from "../layers/dms-core/app/utils/http-status";

const PHOSPHOR_PREFIX = "i-ph-";
const HTTP_INTERNAL_SERVER_ERROR = 500;

let app: App;
let host: HTMLDivElement;

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

const IconStub = defineComponent({
  props: { name: String },
  setup: (props) => () => h("i", { "data-icon": props.name }),
});

function installRuntime() {
  Object.entries({
    computed,
    ref,
    onMounted,
    provide,
    toRef,
    PAGE_FILL_HEIGHT_CLASSES,
    providePageFillHeight,
    HTTP_FORBIDDEN,
    HTTP_NOT_FOUND,
    HTTP_SERVICE_UNAVAILABLE,
    HTTP_UNAUTHORIZED,
  }).forEach(([key, value]) => vi.stubGlobal(key, value));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useDmsRouter", () => ({ back: vi.fn() }));
  vi.stubGlobal("useHomepage", () => "/");
  vi.stubGlobal("useColorModePreference", () => ref("light"));
  vi.stubGlobal("useForcedColorMode", () => ref(undefined));
  vi.stubGlobal("useForcedColorModeReason", () => ref(undefined));
  vi.stubGlobal("useDmsUserSession", () => ({ loggedIn: ref(false) }));
  vi.stubGlobal("useUserLanguage", () => ({ changeLanguage: vi.fn() }));
  vi.stubGlobal("useUniqueLocales", () => ({ uniqueLocales: ref([]) }));
  vi.stubGlobal("useFooterLinks", () => ({ links: ref([]) }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDmsAppConfig", () => ({
    branding: { footer: { localeSwitcher: false } },
  }));
  vi.stubGlobal("useSessionRecovery", () => ({
    loggedIn: ref(true),
    reconcileSession: vi.fn(),
    redirectToAuth: vi.fn(),
  }));
}

/** The icon the card's well draws for `statusCode`. */
function cardIcon(statusCode: number): string | undefined {
  app = createApp(ErrorPage, { error: { statusCode, message: "" } });
  app.config.globalProperties.$t = (key: string) => key;
  app.component("DmsAppLogo", Passthrough);
  app.component("DmsCardPanel", Passthrough);
  app.component("Icon", Passthrough);
  app.component("UIcon", IconStub);
  app.component("UButton", Passthrough);
  app.mount(host);
  return host.querySelector<HTMLElement>("[data-icon]")?.dataset.icon;
}

const isPhosphorIcon = (name: string) =>
  name.startsWith(PHOSPHOR_PREFIX) &&
  Object.hasOwn(phosphor.icons, name.slice(PHOSPHOR_PREFIX.length));

beforeEach(() => {
  installRuntime();
  host = document.createElement("div");
});
afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it.each([
  HTTP_UNAUTHORIZED,
  HTTP_FORBIDDEN,
  HTTP_NOT_FOUND,
  HTTP_INTERNAL_SERVER_ERROR,
  HTTP_SERVICE_UNAVAILABLE,
])(
  "draws the %i card's well with an icon the Phosphor set has (fails on a misspelt name, which leaves the well empty)",
  (statusCode) => {
    const icon = cardIcon(statusCode);
    expect(icon).toBeDefined();
    expect(icon && isPhosphorIcon(icon), icon).toBe(true);
  },
);
