// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Component,
} from "vue";
import {
  installAuthSettingsRuntime,
  PinInput,
} from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";

const { default: TwoFactorPage } =
  await import("../layers/dms-auth/app/custom-pages/auth/2fa.vue");
const { default: ValidatePage } =
  await import("../layers/dms-auth/app/custom-pages/auth/validate.vue");

interface ChallengeQuery {
  token?: string;
  methods?: string;
}

const post = vi.fn();
const toast = vi.fn();
let query: ChallengeQuery;
let app: App;
let host: HTMLDivElement;

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("span", slots.default?.()),
});
const Button = defineComponent({
  props: { label: String },
  setup:
    (props, { slots }) =>
    () =>
      h("button", slots.default?.() ?? props.label),
});
const Alert = defineComponent({
  props: { title: String },
  setup: (props) => () => h("p", { "data-alert": "" }, props.title),
});
const Form = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("form", slots.default?.()),
});

beforeEach(async () => {
  vi.useFakeTimers();
  post.mockReset();
  toast.mockReset();
  installAuthSettingsRuntime();
  for (const [name, value] of Object.entries({
    useI18n: () => ({ t: (key: string) => key }),
    getPluginI18n: () => ({
      i18n: { te: () => true, locale: ref("en"), setLocale: async () => {} },
    }),
    useApiErrorPresenter: () => ({
      resolveError: (error: Error) => ({
        message: error.message,
        severity: "error",
      }),
    }),
    isDmsHydrating: () => false,
    useTranslation: () => ({ processApiMessage: (text: string) => text }),
    useToast: () => ({ add: toast }),
    useDmsRoute: () => ({ path: "/auth/2fa", query }),
    useHomepage: () => "/home",
    useDmsRuntimeConfig: () => ({
      public: { dms: { mustValidateEmail: true } },
    }),
    createDmsError: (error: Error) => error,
    useDmsUserSession: () => ({ loggedIn: ref(true) }),
    useAuthFetch: () => ({ $authFetch: post }),
    withAccountsFlag: () => ({}),
    useCooldown: (
      await import("../layers/dms-auth/app/composables/useCooldown")
    ).useCooldown,
    $fetch: post,
  }))
    vi.stubGlobal(name, value);
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function settle() {
  for (let tick = 0; tick < 10; tick++) {
    await Promise.resolve();
    await nextTick();
  }
}

async function mountPage(page: Component) {
  app = createApp(page);
  app.config.globalProperties.$t = (key: string) => key;
  for (const name of ["UFormField", "UInput", "UIcon", "UBadge", "DmsLink"])
    app.component(name, Passthrough);
  app.component("UButton", Button);
  app.component("UAlert", Alert);
  app.component("UForm", Form);
  app.component("UPinInput", PinInput);
  app.mount(host);
  await settle();
}

async function press(label: string) {
  defined(
    [...host.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === label,
    ),
  ).click();
  await settle();
}

const alerts = () =>
  [...host.querySelectorAll("[data-alert]")].map((node) => node.textContent);

it("drops the failure of the first e-mail once the second-factor code was sent", async () => {
  query = { token: "challenge", methods: "email" };
  post.mockRejectedValueOnce(new Error("unavailable"));
  await mountPage(TwoFactorPage);
  await press("page.2fa.send_email");
  expect(alerts()).toEqual(["unavailable"]);

  post.mockResolvedValueOnce({ success: true });
  await press("page.2fa.send_email");
  expect(toast).toHaveBeenCalledTimes(1);
  expect(alerts()).toEqual([]);
});

it("drops the failure of the first e-mail once a new validation code was sent", async () => {
  query = {};
  post.mockRejectedValueOnce(new Error("unavailable"));
  await mountPage(ValidatePage);
  expect(alerts()).toEqual(["unavailable"]);

  await vi.advanceTimersByTimeAsync(61_000);
  await settle();
  post.mockResolvedValueOnce(undefined);
  await press("page.auth.code.resend");
  expect(toast).toHaveBeenCalledTimes(1);
  expect(alerts()).toEqual([]);
});

it("counts down to the next e-mail without announcing each second (fails when the count sits in a live region of its own)", async () => {
  query = {};
  post.mockResolvedValue(undefined);
  await mountPage(ValidatePage);
  const countdown = defined(host.querySelector('[role="timer"]'));
  const before = countdown.textContent;
  await vi.advanceTimersByTimeAsync(1_000);
  await settle();
  expect(countdown.textContent).not.toBe(before);
  expect(countdown.closest("[aria-live]")?.getAttribute("aria-live")).toBe(
    "off",
  );
});

it("stops counting once the page is left (fails when the interval outlives it)", async () => {
  query = {};
  post.mockResolvedValue(undefined);
  await mountPage(ValidatePage);
  expect(vi.getTimerCount()).toBe(1);
  app.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
