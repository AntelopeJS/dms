// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  reactive,
  ref,
  Suspense,
  watch,
  type App,
  type Ref,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setupFrontendModules } from "#dms/frontend-module";
import { stubDmsState } from "./helpers/dms-state-stub";
import { usePostLoginRedirect } from "../layers/dms-auth/app/composables/usePostLoginRedirect";
import { usePageLayout } from "../layers/dms-layout/app/composables/page/usePageLayout";
import { useSiteLayout } from "../layers/dms-core/app/composables/page/useSiteLayout";
import type { PageLayout } from "../layers/dms-core/app/types/page";
import { isString } from "../layers/dms-core/app/utils/type-check";

const { default: OAuthCompletePage } =
  await import("../layers/dms-auth/app/custom-pages/auth/oauth-complete.vue");

const PATH = "/auth/oauth/complete";
const LAYOUT_URL = `${PATH}/pagelayout`;
const SITE_LAYOUT_URL = "/dms/sitelayout";
const HANDOFF_URL = "/auth/oauth/handoff";
const HOMEPAGE = "/home";

interface Handoff {
  kind: string;
  token?: string;
  provider?: string;
}

const state = new Map<string, Ref<unknown>>();
const authFetch = vi.fn();
const fetchHandoff =
  vi.fn<(options: Parameters<typeof $fetch>[1]) => Promise<Handoff>>();
const navigate = vi.fn();
let mounts = 0;
let route: { path: string; query: Record<string, string> };
let app: App;
let host: HTMLDivElement;

const completionLayout: PageLayout = {
  components: { complete: { options: {} } },
  layout: {},
};

const siteResponse = {
  siteLayout: {
    pages: {
      [PATH]: {
        id: "auth-oauth-complete",
        fullId: "auth-oauth-complete",
        fullSlug: PATH,
        displayName: "Completing",
        layoutUrl: LAYOUT_URL,
        publicAccess: true,
      },
    },
    categories: {},
    banners: [],
  },
  siteLayoutTree: undefined,
  quickActions: undefined,
  modules: {},
  isOwner: false,
};

const Page = defineComponent({
  async setup() {
    const { pageLayout } = await usePageLayout();
    return () =>
      h(
        "main",
        Object.keys(pageLayout.value?.components ?? {}).map((key) =>
          h(OAuthCompletePage, { key }),
        ),
      );
  },
});

function installRuntime() {
  const runtime = {
    runWithContext: <T>(fn: () => T) => fn(),
    $i18n: { setLocale: vi.fn() },
  };
  Object.entries({ computed, ref, watch }).forEach(([key, value]) =>
    vi.stubGlobal(key, value),
  );
  vi.stubGlobal("onMounted", (hook: Parameters<typeof onMounted>[0]) =>
    onMounted(() => {
      mounts += 1;
      const mounted: unknown = hook();
      return mounted;
    }),
  );
  vi.stubGlobal("useDmsApp", () => runtime);
  vi.stubGlobal("useDmsRoute", () => route);
  stubDmsState(state);
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useSiteLayout", useSiteLayout);
  vi.stubGlobal("useHomepage", () => HOMEPAGE);
  vi.stubGlobal("useDmsRuntimeConfig", () => ({ public: { dms: {} } }));
  vi.stubGlobal("useDmsUserSession", () => ({
    fetch: async () => undefined,
    user: ref({ _id: "user" }),
  }));
  vi.stubGlobal("useMultiAccount", () => ({ addCurrentAccount: vi.fn() }));
  vi.stubGlobal("usePostLoginRedirect", usePostLoginRedirect);
  vi.stubGlobal("navigateDms", navigate);
  vi.stubGlobal(
    "$fetch",
    (url: string, options: Parameters<typeof $fetch>[1]) =>
      url === HANDOFF_URL ? fetchHandoff(options) : Promise.reject(url),
  );
}

function mountCompletionPage() {
  route.path = PATH;
  const layout = useSiteLayout();
  layout.siteLayout.value = siteResponse.siteLayout;
  layout.pageLayouts.value = { [LAYOUT_URL]: completionLayout };
  app = createApp({
    render: () => h(Suspense, null, { default: () => h(Page) }),
  });
  app.config.globalProperties.$t = (key: string) => key;
  app.component("UIcon", defineComponent({ setup: () => () => h("i") }));
  app.mount(host);
}

const siteLayoutFetches = () =>
  authFetch.mock.calls.filter(([url]) => url === SITE_LAYOUT_URL).length;

async function settle() {
  for (let tick = 0; tick < 20; tick++) {
    await Promise.resolve();
    await nextTick();
  }
}

async function respond(url: string) {
  await new Promise((resolve) => setTimeout(resolve, 0));
  return url === SITE_LAYOUT_URL ? siteResponse : completionLayout;
}

async function serveModulePages(paths: string[]): Promise<void> {
  await setupFrontendModules([
    {
      name: "workspace-signup",
      options: { public: {} },
      module: {
        setup(sdk) {
          for (const path of paths)
            sdk.registerPage(path, defineComponent({ render: () => null }));
        },
      },
    },
  ]);
}

const NO_WORKSPACE_HANDOFF = {
  kind: "no-workspace",
  token: "assignment-token",
  provider: "google",
};

beforeEach(async () => {
  await setupFrontendModules([]);
  state.clear();
  mounts = 0;

  authFetch.mockImplementation(respond);
  fetchHandoff.mockResolvedValue({ kind: "none" });
  route = reactive({ path: PATH, query: {} });

  navigate.mockImplementation(async (to: string | { path: string }) => {
    route.path = isString(to) ? to : to.path;
  });
  installRuntime();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("consumes the handoff once when the identity refresh remounts the page", async () => {
  const identityRefresh = Promise.withResolvers<undefined>();
  authFetch.mockImplementation(async (url: string) => {
    if (url === SITE_LAYOUT_URL) await identityRefresh.promise;
    return respond(url);
  });
  mountCompletionPage();
  await vi.waitFor(() => expect(mounts).toBeGreaterThanOrEqual(2));
  identityRefresh.resolve(undefined);
  await vi.waitFor(() =>
    expect(navigate).toHaveBeenCalledWith(HOMEPAGE, { replace: true }),
  );
  await settle();

  expect(fetchHandoff).toHaveBeenCalledOnce();
  expect(siteLayoutFetches()).toBe(1);
  expect(navigate).toHaveBeenCalledOnce();

  expect(mounts).toBe(2);
});

it("redirects to the sign-in page once when the handoff fails", async () => {
  fetchHandoff.mockRejectedValue(new Error("offline"));
  mountCompletionPage();
  await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
  await settle();

  expect(fetchHandoff).toHaveBeenCalledOnce();
  expect(navigate).toHaveBeenCalledExactlyOnceWith(
    { path: "/auth", query: { oauth_error: "error.oauth.failed" } },
    { replace: true },
  );
});

it("completes again on a later visit, once the previous one settled", async () => {
  mountCompletionPage();
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());
  await settle();
  app.unmount();

  mountCompletionPage();
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledTimes(2));
  await settle();

  expect(fetchHandoff).toHaveBeenCalledTimes(2);
});

it("sends an account with no workspace to the core screen, without its token, when no module serves /auth/no-workspace", async () => {
  await serveModulePages(["auth/pricing"]);
  fetchHandoff.mockResolvedValue(NO_WORKSPACE_HANDOFF);
  mountCompletionPage();
  await vi.waitFor(() => expect(navigate).toHaveBeenCalled());

  expect(navigate).toHaveBeenCalledExactlyOnceWith(
    { path: "/auth/not-a-member" },
    { replace: true },
  );
});

it("hands an account with no workspace to the module page, with its token, when a module serves /auth/no-workspace", async () => {
  await serveModulePages(["auth/no-workspace"]);
  fetchHandoff.mockResolvedValue(NO_WORKSPACE_HANDOFF);
  mountCompletionPage();
  await vi.waitFor(() => expect(navigate).toHaveBeenCalled());

  expect(navigate).toHaveBeenCalledExactlyOnceWith(
    {
      path: "/auth/no-workspace",
      query: { token: "assignment-token", provider: "google" },
    },
    { replace: true },
  );
});
