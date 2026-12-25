// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  nextTick,
  defineComponent,
  h,
  reactive,
  ref,
  watchEffect,
  type App,
} from "vue";
import { z } from "zod";
import SignupPage from "../layers/dms-auth/app/custom-pages/auth/signup.vue";
import { isFunction } from "../layers/dms-core/app/utils/type-check";
import {
  browserRuntime,
  engine,
  hydrate,
  serverRender,
  stubApiData,
} from "./helpers/api-data-runtime";

type Query = Record<string, string | string[]>;

const route = reactive<{ query: Query }>({ query: {} });
let app: App;
let host: HTMLDivElement;
const locale = ref("en");
const setLocale = vi.fn(async (code: string) => {
  locale.value = code;
});
const authFetch = vi.fn();
const FORM_TITLE = "page.signup.create_account_title";

const Passthrough = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h("div", { "data-testid": attrs["data-testid"] }, slots.default?.()),
});

const LinkButton = defineComponent({
  props: { label: String, to: String },
  setup: (props) => () => h("a", { href: props.to }, props.label),
});

function installRuntime() {
  Object.entries({ computed, ref, reactive, watchEffect }).forEach(
    ([key, value]) => vi.stubGlobal(key, value),
  );
  vi.stubGlobal("useI18n", () => ({
    locale,
    locales: ref([{ code: "en" }, { code: "fr" }]),
    setLocale,
  }));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { mustValidateEmail: true } },
  }));
  vi.stubGlobal("useHomepage", () => "/");
  vi.stubGlobal("useDmsApp", () => ({
    runWithContext: <T>(fn: () => T) => fn(),
  }));
  vi.stubGlobal("useDmsRoute", () => route);
  stubApiData(authFetch);
  vi.stubGlobal("passwordSchema", z.string());
  vi.stubGlobal("usePasswordStrength", () => ({
    strength: ref([]),
    score: ref(0),
    color: ref("error"),
  }));
}

function mountSignup(query: typeof route.query) {
  route.query = query;
  app = createApp(SignupPage);
  browserRuntime(app);
  app.config.globalProperties.$t = (key: string) => key;
  for (const name of [
    "DmsCardPanel",
    "UIcon",
    "UForm",
    "UFormField",
    "UInput",
    "DmsOAuthButtons",
    "DmsPasswordStrength",
    "DmsLink",
  ]) {
    app.component(name, Passthrough);
  }
  app.component("UButton", LinkButton);
  app.mount(host);
}

/** Let the invitation check the page starts settle. */
async function settle() {
  for (let tick = 0; tick < 4; tick++) await nextTick();
  await new Promise((done) => setTimeout(done, 0));
}

function refusal(code: string) {
  return { statusCode: 400, data: code };
}

beforeEach(() => {
  locale.value = "en";
  setLocale.mockClear();
  authFetch.mockReset();
  authFetch.mockResolvedValue(undefined);
  installRuntime();
  host = document.createElement("div");
});
afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it.each<Query>([{}, { token: "" }, { token: ["a", "b"] }])(
  "explains an invitation link without its token (%o)",
  (query) => {
    expect(() => mountSignup(query)).not.toThrow();
    expect(
      host.querySelector('[data-testid="signup-invalid-invitation"]'),
    ).not.toBe(null);
    expect(host.textContent).toContain(
      "page.signup.invalid_invitation_description",
    );
    expect(host.querySelector('a[href="/auth"]')?.textContent).toBe(
      "button.login",
    );
    expect(authFetch).not.toHaveBeenCalled();
  },
);

it("shows the signup form once the server accepts the invitation", async () => {
  mountSignup({ token: "invite-token", email: "new@local.test" });
  expect(
    host.querySelector('[data-testid="signup-checking-invitation"]'),
  ).not.toBe(null);
  expect(host.textContent).not.toContain("page.signup.submit");

  await settle();

  expect(authFetch).toHaveBeenCalledWith(
    "/api/auth/validate-invite-token",
    expect.objectContaining({
      method: "POST",
      body: { token: "invite-token", email: "new@local.test" },
    }),
  );
  expect(host.querySelector('[data-testid="signup-invalid-invitation"]')).toBe(
    null,
  );
  expect(host.textContent).toContain(FORM_TITLE);
  expect(host.textContent).toContain("page.signup.submit");
});

it.each([
  ["error.invite_revoked", "page.signup.invitation_revoked"],
  ["error.invite_replaced", "page.signup.invitation_replaced"],
  ["error.invite_expired", "page.signup.invitation_expired"],
  ["error.invite_used", "page.signup.invitation_used"],
  ["error.invalid_token", "page.signup.invalid_invitation"],
])(
  "says why a refused invitation link (%s) cannot sign up, instead of the form",
  async (code, notice) => {
    authFetch.mockRejectedValue(refusal(code));
    mountSignup({ token: "stale-token", email: "new@local.test" });

    await settle();

    expect(
      host.querySelector('[data-testid="signup-invalid-invitation"]'),
    ).not.toBe(null);
    expect(host.textContent).toContain(`${notice}_title`);
    expect(host.textContent).toContain(`${notice}_description`);
    expect(host.textContent).not.toContain("page.signup.submit");
    expect(host.querySelector('a[href="/auth"]')?.textContent).toBe(
      "button.login",
    );
  },
);

it("keeps the form when the invitation check fails for another reason", async () => {
  authFetch.mockRejectedValue({ statusCode: 500 });
  mountSignup({ token: "invite-token", email: "new@local.test" });

  await settle();

  expect(host.querySelector('[data-testid="signup-invalid-invitation"]')).toBe(
    null,
  );
  expect(host.textContent).toContain("page.signup.submit");
});

it.each([
  ["login", { joinBy: "login" }, true],
  ["login", { joinBy: "login", hasAccount: true }, false],
])(
  "asks for the account when the link says to join by %s (%o)",
  async (_joinBy, answer, tellsHowToCreateOne) => {
    authFetch.mockResolvedValue(answer);
    mountSignup({ token: "invite-token", email: "known@local.test" });

    await settle();

    expect(host.textContent).toContain("page.signup.join_title");
    expect(host.textContent).toContain("page.signup.join_submit");
    expect(host.textContent).not.toContain("page.signup.submit");
    expect(
      host.textContent?.includes("page.signup.join_new_here") ?? false,
    ).toBe(tellsHowToCreateOne);
  },
);

it("opens in the language the invitation was written in", () => {
  mountSignup({ token: "invite-token", email: "new@local.test", lang: "fr" });
  expect(setLocale).toHaveBeenCalledWith("fr");
  expect(locale.value).toBe("fr");
});

it.each<Query>([{}, { lang: "en" }, { lang: "de" }, { lang: ["fr", "en"] }])(
  "keeps the current language for an invitation link carrying %o",
  (query) => {
    mountSignup({ token: "invite-token", email: "new@local.test", ...query });
    expect(setLocale).not.toHaveBeenCalled();
    expect(locale.value).toBe("en");
  },
);

it("opens the homepage with no validation round, and checks the invitation no more once the registration consumed it (fails when the sign-in's move to the new account's data reads the check again, which answers that the invitation is used)", async () => {
  const register = vi.fn().mockResolvedValue({});
  vi.stubGlobal("$fetch", register);
  const Form = defineComponent({
    inheritAttrs: false,
    setup:
      (_, { attrs, slots }) =>
      () =>
        h(
          "form",
          {
            onSubmit: (event: Event) => {
              event.preventDefault();
              const submit: unknown = attrs.onSubmit;
              if (isFunction(submit)) submit({ data: attrs.state });
            },
          },
          slots.default?.(),
        ),
  });
  const app = createApp(SignupPage);
  const runtime = browserRuntime(app);
  const scopeTo = (scope: string) =>
    app.runWithContext(() => engine.setDmsAsyncDataScope(scope));
  const openDashboard = vi.fn(async () => scopeTo("account-2"));
  vi.stubGlobal("usePostLoginRedirect", openDashboard);
  route.query = { token: "invite-token", email: "new@local.test" };
  app.config.globalProperties.$t = (key: string) => key;
  for (const name of [
    "DmsCardPanel",
    "UIcon",
    "UFormField",
    "UInput",
    "DmsOAuthButtons",
    "DmsPasswordStrength",
    "DmsLink",
  ])
    app.component(name, Passthrough);
  app.component("UForm", Form);
  app.component("UButton", LinkButton);
  app.mount(host);
  await settle();
  expect(authFetch).toHaveBeenCalledTimes(1);

  host
    .querySelector("form")
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
  await settle();

  expect(register).toHaveBeenCalledWith(
    "/auth/register",
    expect.objectContaining({ method: "POST" }),
  );
  expect(runtime.asyncDataScope).toBe("account-2");
  expect(openDashboard).toHaveBeenCalledWith("/");
  expect(authFetch).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain(FORM_TITLE);
  expect(host.querySelector('[data-testid="signup-checking-invitation"]')).toBe(
    null,
  );
  app.unmount();
});

it("renders a refused invitation's notice on the server, and the browser does not check it again", async () => {
  authFetch.mockRejectedValue(refusal("error.invite_revoked"));
  route.query = { token: "stale-token", email: "new@local.test" };
  const register = (application: App) => {
    application.config.globalProperties.$t = (key: string) => key;
    for (const name of [
      "DmsCardPanel",
      "UIcon",
      "UForm",
      "UFormField",
      "UInput",
      "DmsOAuthButtons",
      "DmsPasswordStrength",
      "DmsLink",
    ])
      application.component(name, Passthrough);
    application.component("UButton", LinkButton);
  };
  vi.stubEnv("SSR", true);
  const { html, payload } = await serverRender(SignupPage, register);
  vi.stubEnv("SSR", false);
  expect(html).toContain("page.signup.invitation_revoked_title");
  expect(html).not.toContain("page.signup.submit");
  expect(authFetch).toHaveBeenCalledTimes(1);

  authFetch.mockClear();
  const hydrated = hydrate(SignupPage, html, payload, register);
  app = hydrated.app;
  await settle();
  expect(authFetch).not.toHaveBeenCalled();
  expect(hydrated.container.textContent).toContain(
    "page.signup.invitation_revoked_title",
  );
  vi.unstubAllEnvs();
});
