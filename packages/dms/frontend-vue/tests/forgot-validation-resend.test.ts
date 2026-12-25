// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
import { installAuthSettingsRuntime } from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";
import { UButton, UInput } from "./helpers/mockup-ui-stubs";

const { default: ForgotValidationPage } =
  await import("../layers/dms-auth/app/custom-pages/auth/forgot-validation.vue");

const WRONG_CODE = "ABCDE23456";
const CODE_REFUSAL = {
  statusCode: 400,
  data: "error.invalid_or_expired_token",
};
const RATE_LIMITED = { statusCode: 429, data: "error.rate_limited" };

let app: App;
let host: HTMLDivElement;
const authFetch = vi.fn();
const toastAdd = vi.fn();

const Form = defineComponent({
  props: { state: { type: Object, required: true } },
  emits: ["submit"],
  setup: (props, { emit, expose, slots }) => {
    const errors = ref<{ name: string; message: string }[]>([]);
    expose({
      setErrors: (next: typeof errors.value) => {
        errors.value = next;
      },
      getErrors: () => errors.value,
      validate: () => Promise.resolve(props.state),
    });
    return () =>
      h(
        "form",
        {
          onSubmit: (event: Event) => {
            event.preventDefault();
            emit("submit", { data: props.state });
          },
        },
        [
          slots.default?.(),
          h(
            "div",
            { "data-testid": "code-error" },
            errors.value.map(({ message }) => message),
          ),
        ],
      );
  },
});

const Alert = defineComponent({
  props: { title: String, description: String },
  setup: (props) => () =>
    h("div", { "data-testid": "form-error" }, props.title),
});

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("span", slots.default?.()),
});

function installRuntime() {
  installAuthSettingsRuntime();
  Object.entries({ computed, ref, reactive, watch, onMounted }).forEach(
    ([key, value]) => vi.stubGlobal(key, value),
  );
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (message: string) => message,
  }));
  vi.stubGlobal("useToast", () => ({ add: toastAdd }));
  vi.stubGlobal("useDmsApp", () => ({
    runWithContext: <Result>(fn: () => Result) => fn(),
  }));
  vi.stubGlobal("useDmsRoute", () => ({
    query: { email: "member@local.test" },
  }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("navigateDms", vi.fn());

  vi.stubGlobal("useCooldown", () => ({
    cooldown: ref(0),
    startCooldown: vi.fn(),
  }));
}

function mountPage() {
  app = createApp(ForgotValidationPage);
  app.config.globalProperties.$t = (key: string) => key;
  app.component("UForm", Form);
  app.component("UAlert", Alert);
  app.component("UButton", UButton);
  app.component("UFormField", Passthrough);
  app.component("UInput", UInput);
  app.component("DmsLink", Passthrough);
  app.component("UIcon", Passthrough);
  app.component("I18nT", Passthrough);
  app.mount(host);
}

async function settle() {
  for (let tick = 0; tick < 5; tick++) {
    await Promise.resolve();
    await nextTick();
  }
}

const codeError = () =>
  host.querySelector('[data-testid="code-error"]')?.textContent ?? "";
const formError = () => host.querySelector('[data-testid="form-error"]');

function resendButton(): HTMLButtonElement {
  const button = [...host.querySelectorAll("button")].find(
    (entry) => entry.textContent?.trim() === "page.auth.code.resend",
  );
  if (!button) throw new Error("No resend link");
  return button;
}

async function typeCode(code: string) {
  const input = defined(host.querySelector<HTMLInputElement>("input"));
  input.value = code;
  input.dispatchEvent(new Event("input"));
  defined(host.querySelector("form")).dispatchEvent(new Event("submit"));
  await settle();
}

async function resend() {
  resendButton().click();
  await settle();
}

beforeEach(() => {
  authFetch.mockReset();
  toastAdd.mockReset();
  installRuntime();
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

it("drops the refusal of the previous code once a new one is sent", async () => {
  authFetch.mockRejectedValueOnce(CODE_REFUSAL);
  mountPage();
  await typeCode(WRONG_CODE);
  expect(codeError()).not.toBe("");

  authFetch.mockResolvedValueOnce(undefined);
  await resend();

  expect(authFetch).toHaveBeenLastCalledWith("/api/auth/forgot-password", {
    method: "POST",
    body: { email: "member@local.test" },
  });
  expect(toastAdd).toHaveBeenCalledWith(
    expect.objectContaining({ color: "success" }),
  );
  expect(codeError()).toBe("");
});

it("drops a refused resend's alert once a new code is sent", async () => {
  mountPage();
  authFetch.mockRejectedValueOnce(RATE_LIMITED);
  await resend();
  expect(formError()).not.toBe(null);

  authFetch.mockResolvedValueOnce(undefined);
  await resend();

  expect(formError()).toBe(null);
});

it("keeps the refusal of the code when the new one could not be sent", async () => {
  authFetch.mockRejectedValueOnce(CODE_REFUSAL);
  mountPage();
  await typeCode(WRONG_CODE);
  const refusal = codeError();

  authFetch.mockRejectedValueOnce(RATE_LIMITED);
  await resend();

  expect(codeError()).toBe(refusal);
  expect(formError()).not.toBe(null);
});
