// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  reactive,
  ref,
  watch,
  watchEffect,
  type App,
  type Component,
} from "vue";
import { usePostLoginRedirect } from "../layers/dms-auth/app/composables/usePostLoginRedirect";
import {
  type DmsFrontendRuntime,
  setupFrontendModules,
} from "#dms/frontend-module";
import type { withAccountsFlag } from "../layers/dms-auth/app/utils/accountsFlow";
import {
  installAuthSettingsRuntime,
  PinInput,
} from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";

const { default: OAuthCompletePage } =
  await import("../layers/dms-auth/app/custom-pages/auth/oauth-complete.vue");
const { default: LoginPage } =
  await import("../layers/dms-auth/app/custom-pages/auth/login.vue");
const { default: TwoFactorPage } =
  await import("../layers/dms-auth/app/custom-pages/auth/2fa.vue");
const { default: BackupCodePage } =
  await import("../layers/dms-auth/app/custom-pages/auth/backup.vue");

const HOMEPAGE = "/home";
const navigate = vi.fn();
const fetchApi = vi.fn();
let route: Pick<DmsFrontendRuntime["route"], "path" | "query">;
let app: App;
let host: HTMLDivElement;

const Form = defineComponent({
  props: { state: { type: Object, required: true } },
  emits: ["submit"],
  setup: (props, { emit, expose, slots }) => {
    expose({ setErrors: () => undefined, getErrors: () => [] });
    return () =>
      h(
        "form",
        {
          onSubmit: (event: Event) => {
            event.preventDefault();
            emit("submit", { data: props.state });
          },
        },
        slots.default?.(),
      );
  },
});
const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("span", slots.default?.()),
});

function installRuntime() {
  installAuthSettingsRuntime();
  Object.entries({
    computed,
    ref,
    reactive,
    watch,
    watchEffect,
    onMounted,
  }).forEach(([key, value]) => vi.stubGlobal(key, value));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (message: string) => message,
  }));
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useHomepage", () => HOMEPAGE);
  vi.stubGlobal("useDmsRuntimeConfig", () => ({ public: { dms: {} } }));
  vi.stubGlobal("useDmsApp", () => ({
    runWithContext: <Result>(fn: () => Result) => fn(),
    $i18n: { setLocale: vi.fn() },
  }));
  vi.stubGlobal("useDmsUserSession", () => ({
    fetch: async () => undefined,
    user: ref({ _id: "user" }),
  }));
  vi.stubGlobal("useMultiAccount", () => ({ addCurrentAccount: vi.fn() }));
  vi.stubGlobal("useSiteLayout", () => ({ refresh: async () => undefined }));
  vi.stubGlobal(
    "withAccountsFlag",
    (_query: Parameters<typeof withAccountsFlag>[0], extra = {}) => extra,
  );
  vi.stubGlobal("usePostLoginRedirect", usePostLoginRedirect);
  vi.stubGlobal("navigateDms", navigate);
  vi.stubGlobal("$fetch", fetchApi);
}

function mountPage(page: Component) {
  app = createApp(page);
  app.config.globalProperties.$t = (key: string) => key;
  for (const name of ["UButton", "UFormField", "UInput", "UIcon", "DmsLink"])
    app.component(name, Passthrough);
  app.component("UForm", Form);
  app.component("UPinInput", PinInput);
  app.mount(host);
}

async function settle() {
  for (let tick = 0; tick < 10; tick++) {
    await Promise.resolve();
    await nextTick();
  }
}

async function submit(code: string) {
  const input = host.querySelector<HTMLInputElement>('[data-testid="code"]');
  if (input) {
    input.value = code;
    input.dispatchEvent(new Event("input"));
    await settle();
  }
  defined(host.querySelector("form")).dispatchEvent(new Event("submit"));
  await settle();
}

beforeEach(() => {
  navigate.mockReset();
  fetchApi.mockReset();
  installRuntime();
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

it("replaces the OAuth completion page with the destination", async () => {
  route = { path: "/auth/oauth/complete", query: { redirect: "/settings" } };
  fetchApi.mockResolvedValueOnce({ kind: "none" });
  mountPage(OAuthCompletePage);
  await settle();

  expect(fetchApi).toHaveBeenCalledWith("/auth/oauth/handoff", {
    method: "POST",
  });
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith("/settings", { replace: true });
});

it("replaces the second-factor page with the destination", async () => {
  route = {
    path: "/auth/2fa",
    query: { token: "spent-token", methods: "totp" },
  };
  fetchApi.mockResolvedValueOnce(undefined);
  mountPage(TwoFactorPage);
  await settle();
  await submit("123456");

  expect(fetchApi).toHaveBeenCalledWith("/auth/verify-2fa", {
    method: "POST",
    body: { token: "spent-token", code: "123456", method: "totp" },
  });
  expect(navigate).toHaveBeenCalledWith(HOMEPAGE, { replace: true });
});

it("replaces the backup code page with the destination", async () => {
  route = { path: "/auth/backup", query: { token: "spent-token" } };
  fetchApi.mockResolvedValueOnce(undefined);
  mountPage(BackupCodePage);
  await settle();
  defined(host.querySelector("form")).dispatchEvent(new Event("submit"));
  await settle();

  expect(fetchApi).toHaveBeenCalledWith(
    "/auth/verify-2fa",
    expect.objectContaining({ method: "POST" }),
  );
  expect(navigate).toHaveBeenCalledWith(HOMEPAGE, { replace: true });
});

describe("the destination a sign-in address names", () => {
  const FOREIGN = [
    "https://elsewhere.example/",
    "//elsewhere.example/",
    "/\t/elsewhere.example/",
    "/\n/elsewhere.example/",
    "/\\elsewhere.example/",
    "reports",
  ];
  const OWN = "/reports?next=https://a.example/b#top";

  beforeEach(() => {
    vi.stubGlobal("useAuthLinks", () => ({ links: ref([]) }));
    vi.stubGlobal("useSystemState", () => ({ metaTitle: ref(undefined) }));
    vi.stubGlobal("useOAuthErrorToast", () => {});
    vi.stubGlobal("isFromAccountsList", () => false);
    vi.stubGlobal("useDmsRuntimeConfig", () => ({
      public: { dms: { loginPrefill: {} } },
    }));
  });

  async function signIn(redirect: string) {
    route = { path: "/auth", query: { redirect } };
    fetchApi.mockResolvedValueOnce({ user: { _id: "user" } });
    mountPage(LoginPage);
    await settle();
    await submit("");
  }

  async function completeOAuth(redirect: string) {
    route = { path: "/auth/oauth/complete", query: { redirect } };
    fetchApi.mockResolvedValueOnce({ kind: "none" });
    mountPage(OAuthCompletePage);
    await settle();
  }

  it.each(FOREIGN)("is the homepage for %j", async (redirect) => {
    await signIn(redirect);
    expect(navigate.mock.calls).toEqual([[HOMEPAGE, {}]]);
    app.unmount();
    navigate.mockReset();
    await completeOAuth(redirect);
    expect(navigate.mock.calls).toEqual([[HOMEPAGE, { replace: true }]]);
  });

  it("goes along from the sign-in page and the provider's completion page to the second factor", async () => {
    const challenge = { token: "challenge", methods: "totp", redirect: OWN };
    route = { path: "/auth", query: { redirect: OWN } };
    fetchApi.mockResolvedValueOnce({
      requires_2fa: true,
      two_factor_token: "challenge",
      methods: ["totp"],
    });
    mountPage(LoginPage);
    await settle();
    await submit("");
    expect(navigate.mock.calls).toEqual([
      [{ path: "/auth/2fa", query: challenge }],
    ]);
    app.unmount();
    navigate.mockReset();
    route = { path: "/auth/oauth/complete", query: { redirect: OWN } };
    fetchApi.mockResolvedValueOnce({
      kind: "2fa",
      token: "challenge",
      methods: ["totp"],
    });
    mountPage(OAuthCompletePage);
    await settle();
    expect(navigate.mock.calls).toEqual([
      [{ path: "/auth/2fa", query: challenge }, { replace: true }],
    ]);
  });

  it.each([
    { page: TwoFactorPage, path: "/auth/2fa" },
    { page: BackupCodePage, path: "/auth/backup" },
  ])(
    "opens after the code of $path, and only on this site",
    async ({ page, path }) => {
      for (const [redirect, opened] of [
        [OWN, OWN],
        ["//elsewhere.example/", HOMEPAGE],
      ]) {
        route = { path, query: { token: "t", methods: "totp", redirect } };
        fetchApi.mockResolvedValueOnce(undefined);
        mountPage(page);
        await settle();
        await submit("123456");
        expect(navigate.mock.calls).toEqual([[opened, { replace: true }]]);
        app.unmount();
        navigate.mockReset();
      }
    },
  );

  it("is a page of this site with its query and hash", async () => {
    await signIn(OWN);
    expect(navigate.mock.calls).toEqual([[OWN, {}]]);
    app.unmount();
    navigate.mockReset();
    await completeOAuth(OWN);
    expect(navigate.mock.calls).toEqual([[OWN, { replace: true }]]);
  });
});

describe("a right second factor on an account without a workspace", () => {
  const ASSIGNMENT = {
    requires_tenant_assignment: true,
    tenant_assignment_token: "assignment-1",
  };
  const PAGES = [
    { page: TwoFactorPage, path: "/auth/2fa" },
    { page: BackupCodePage, path: "/auth/backup" },
  ];

  it.each(PAGES)(
    "leaves $path for the workspace page with the assignment token",
    async ({ page, path }) => {
      await setupFrontendModules([
        {
          name: "workspace-signup",
          options: { public: {} },
          module: {
            setup: (sdk) => sdk.registerPage("auth/no-workspace", Passthrough),
          },
        },
      ]);
      route = { path, query: { token: "spent-token", methods: "totp" } };
      fetchApi.mockResolvedValueOnce(ASSIGNMENT);
      mountPage(page);
      await settle();
      await submit("123456");

      expect(navigate.mock.calls).toEqual([
        [
          { path: "/auth/no-workspace", query: { token: "assignment-1" } },
          { replace: true },
        ],
      ]);
    },
  );
});
