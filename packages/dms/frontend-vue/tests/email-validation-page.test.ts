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
  type App,
} from "vue";
import {
  installAuthSettingsRuntime,
  PinInput,
} from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";
import { UButton } from "./helpers/mockup-ui-stubs";
import { usePostLoginRedirect } from "../layers/dms-auth/app/composables/usePostLoginRedirect";

const { default: ValidatePage } =
  await import("../layers/dms-auth/app/custom-pages/auth/validate.vue");

const CODE = "ABC123";
const HOMEPAGE = "/home";
const REQUEST_ROUTE = "/api/auth/request-email-verification";
const VERIFY_ROUTE = "/api/auth/verify-email";
const REPLACE = { replace: true };
const ALREADY_VALIDATED = {
  statusCode: 400,
  data: "error.email_already_validated",
};

interface SessionUser {
  isValidated: boolean;
}

let app: App;
let host: HTMLDivElement;
let stored: SessionUser;
const user = ref<SessionUser | null>(null);
const authFetch = vi.fn();
const navigate = vi.fn();

const Form = defineComponent({
  props: { state: { type: Object, required: true } },
  emits: ["submit"],
  setup: (props, { emit, expose, slots }) => {
    expose({ submit: () => emit("submit", { data: props.state }) });
    return () => h("form", slots.default?.());
  },
});

const Alert = defineComponent({
  props: { title: String },
  setup: (props) => () =>
    h("div", { "data-testid": "form-error" }, props.title),
});

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("span", slots.default?.()),
});

function installRuntime(
  query: Record<string, string>,
  mustValidateEmail = true,
) {
  installAuthSettingsRuntime();
  Object.entries({ computed, ref, reactive, watch, onMounted }).forEach(
    ([key, value]) => vi.stubGlobal(key, value),
  );
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (message: string) => message,
  }));
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.stubGlobal("useDmsApp", () => ({
    runWithContext: <Result>(fn: () => Result) => fn(),
    $i18n: { setLocale: vi.fn() },
  }));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { mustValidateEmail } },
  }));
  vi.stubGlobal("useHomepage", () => HOMEPAGE);
  vi.stubGlobal("useDmsRoute", () => ({ query }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useDmsUserSession", () => ({
    user,
    loggedIn: computed(() => user.value !== null),
    fetch: async () => {
      user.value = { ...stored };
    },
  }));
  vi.stubGlobal("useMultiAccount", () => ({ addCurrentAccount: vi.fn() }));
  vi.stubGlobal("useSiteLayout", () => ({ refresh: vi.fn() }));
  vi.stubGlobal("usePostLoginRedirect", usePostLoginRedirect);
  vi.stubGlobal("navigateDms", navigate);
  vi.stubGlobal("createDmsError", (error: { message: string }) =>
    Object.assign(new Error(error.message), error),
  );
  vi.stubGlobal("HTTP_BAD_REQUEST", 400);
  vi.stubGlobal("INVALID_REQUEST", "Invalid request");
  vi.stubGlobal("useCooldown", () => ({
    cooldown: ref(0),
    startCooldown: vi.fn(),
  }));
}

function mountPage() {
  app = createApp(ValidatePage);
  app.config.globalProperties.$t = (key: string) => key;
  app.component("UForm", Form);
  app.component("UAlert", Alert);
  app.component("UButton", UButton);
  app.component("UPinInput", PinInput);
  app.component("UIcon", Passthrough);
  app.mount(host);
}

async function settle() {
  for (let tick = 0; tick < 5; tick++) {
    await Promise.resolve();
    await nextTick();
  }
}

async function typeCode() {
  const input = defined(
    host.querySelector<HTMLInputElement>('[data-testid="code"]'),
  );
  input.value = CODE;
  input.dispatchEvent(new Event("input"));
  await settle();
}

const formError = () => host.querySelector('[data-testid="form-error"]');

beforeEach(() => {
  stored = { isValidated: false };
  user.value = { isValidated: false };
  authFetch.mockReset();
  authFetch.mockImplementation(async (route: string) => {
    if (route === VERIFY_ROUTE) stored = { isValidated: true };
  });
  navigate.mockReset();
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("email validation page", () => {
  it("asks for a first code as it opens, without replacing one already mailed", async () => {
    installRuntime({ redirect: "/projects" });
    mountPage();
    await settle();

    expect(authFetch.mock.calls).toEqual([
      [REQUEST_ROUTE, { method: "POST", body: { keep_live_code: true } }],
    ]);
    expect(formError()).toBe(null);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ["the page the sign-in asked for", "/projects?tab=2", "/projects?tab=2"],
    ["the homepage, not another site", "//evil.test/phish", HOMEPAGE],
  ])(
    "opens %s once the renewed session says the email is validated",
    async (_, redirect, destination) => {
      installRuntime({ redirect });
      let validatedAtOpen: boolean | undefined;
      navigate.mockImplementation(() => {
        validatedAtOpen = user.value?.isValidated;
      });
      mountPage();
      await typeCode();

      expect(authFetch).toHaveBeenLastCalledWith(VERIFY_ROUTE, {
        method: "POST",
        body: { token: CODE },
      });
      expect(navigate.mock.calls).toEqual([[destination, REPLACE]]);
      expect(validatedAtOpen).toBe(true);
    },
  );

  it("goes on when an administrator validated the email since the sign-in", async () => {
    installRuntime({ redirect: "/projects" });
    stored = { isValidated: true };
    authFetch.mockRejectedValue(ALREADY_VALIDATED);
    mountPage();
    await settle();

    expect(navigate.mock.calls).toEqual([["/projects", REPLACE]]);
    expect(formError()).toBe(null);
  });

  it("sends a signed-out visitor to the sign-in, and asks for no code", async () => {
    installRuntime({ redirect: "/projects" });
    user.value = null;
    mountPage();
    await settle();

    expect(navigate.mock.calls).toEqual([
      [{ path: "/auth", query: { redirect: "/projects" } }, REPLACE],
    ]);
    expect(authFetch).not.toHaveBeenCalled();
  });

  it("stays an invalid request where emails are not validated", () => {
    installRuntime({}, false);
    expect(mountPage).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(authFetch).not.toHaveBeenCalled();
  });
});
