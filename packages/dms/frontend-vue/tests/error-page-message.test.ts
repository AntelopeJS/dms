// @vitest-environment jsdom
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
import { UButton } from "./helpers/mockup-ui-stubs";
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

const TECHNICAL_MESSAGE = "DMS backend request failed";

let app: App;
let host: HTMLDivElement;

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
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

function mountError(statusCode: number, message = TECHNICAL_MESSAGE) {
  app = createApp(ErrorPage, {
    error: { statusCode, message },
  });
  app.config.globalProperties.$t = (key: string) => key;
  app.component("DmsAppLogo", Passthrough);
  app.component("DmsCardPanel", Passthrough);
  app.component("Icon", Passthrough);
  app.component("UIcon", Passthrough);
  app.component("UButton", UButton);
  app.mount(host);
  return host.textContent ?? "";
}

beforeEach(() => {
  installRuntime();
  host = document.createElement("div");
});
afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it.each([HTTP_NOT_FOUND, HTTP_FORBIDDEN, HTTP_SERVICE_UNAVAILABLE])(
  "keeps the technical cause off the %i card",
  (statusCode) => {
    const text = mountError(statusCode);
    expect(text).toContain(`error.${statusCode}.description`);
    expect(text).not.toContain(TECHNICAL_MESSAGE);
  },
);

function copyButton(): HTMLButtonElement | null {
  return host.querySelector("button[aria-label^='dms.button.copy']");
}

/**
 * jsdom has no `ClipboardItem`, so `@vueuse/core` falls back to copying through
 * a selected textarea, which this records.
 */
function stubExecCommand() {
  const copied: string[] = [];
  Object.defineProperty(window.navigator, "clipboard", {
    value: {},
    configurable: true,
  });
  Object.defineProperty(document, "execCommand", {
    value: vi.fn(() => {
      copied.push(document.querySelector("textarea")?.value ?? "");
      return true;
    }),
    configurable: true,
  });
  return copied;
}

it("copies the status code followed by the message", async () => {
  const copied = stubExecCommand();
  mountError(500);
  const button = copyButton();
  expect(button?.getAttribute("aria-label")).toBe("dms.button.copy");

  button?.click();
  await vi.waitFor(() => expect(copied).toHaveLength(1));
  expect(copied).toEqual([`500 ${TECHNICAL_MESSAGE}`]);
});

it.each([HTTP_NOT_FOUND, HTTP_FORBIDDEN, HTTP_SERVICE_UNAVAILABLE])(
  "offers no copy button on the %i card",
  (statusCode) => {
    mountError(statusCode);
    expect(copyButton()).toBeNull();
  },
);

it("still shows the message of an unexpected error", () => {
  expect(mountError(500)).toContain(TECHNICAL_MESSAGE);
});

it("never shows the backend's address a failed request names", () => {
  const text = mountError(
    502,
    '[GET] "http://10.0.0.4:5010/dms/page?path=%2Fprojects": 502 Bad Gateway',
  );
  expect(text).toContain("502 Bad Gateway");
  expect(text).not.toContain("10.0.0.4");
  expect(text).not.toContain("/dms/page");
});

it("drops an address anywhere in the message, and an empty remainder", async () => {
  const { publicErrorMessage } =
    await import("../layers/dms-layout/app/entries/utils/publicErrorMessage");
  expect(
    publicErrorMessage(
      "fetch failed: connect ECONNREFUSED http://127.0.0.1:5010/api",
    ),
  ).toBe("fetch failed: connect ECONNREFUSED");
  expect(publicErrorMessage("http://127.0.0.1:5010/api")).toBeUndefined();
  expect(publicErrorMessage(undefined)).toBeUndefined();
});
