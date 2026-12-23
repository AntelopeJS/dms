// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as vue from "vue";
import { z } from "zod";
import Form from "@nuxt/ui/components/Form.vue";
import FormField from "@nuxt/ui/components/FormField.vue";
import Input from "@nuxt/ui/components/Input.vue";
import Checkbox from "@nuxt/ui/components/Checkbox.vue";
import Button from "@nuxt/ui/components/Button.vue";
import { browserRuntime, engine } from "./helpers/api-data-runtime";
import Login from "../layers/dms-auth/app/custom-pages/auth/login.vue";

type LoginPrefill = NonNullable<
  ReturnType<typeof engine.useDmsRuntimeConfig>["public"]["dms"]["loginPrefill"]
>;

const fetch = vi.fn();
let app: vue.App;
let host: HTMLDivElement;
const metaTitle = vue.ref("");

beforeEach(() => {
  fetch.mockReset();
  for (const [name, value] of Object.entries({ ...vue, ...engine }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("$fetch", fetch);
  vi.stubGlobal("useHomepage", () => "/");
  vi.stubGlobal("useAuthLinks", () => ({ links: vue.ref([]) }));
  vi.stubGlobal("useSystemState", () => ({ metaTitle }));
  vi.stubGlobal("useOAuthErrorToast", () => {});
  vi.stubGlobal("isFromAccountsList", () => false);
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

async function mount(prefill?: LoginPrefill) {
  app = vue.createApp(Login);
  browserRuntime(app);
  app.runWithContext(() => {
    engine.useDmsRuntimeConfig().public.dms = {
      baseURL: "https://api.test",
      loginPrefill: prefill,
    };
    engine.updateDmsAppConfig([
      { module: "login-test", config: { ui: { icons: {} }, branding: {} } },
    ]);
  });
  app.config.globalProperties.$t = (key: string) => key;
  for (const [name, component] of Object.entries({
    UForm: Form,
    UFormField: FormField,
    UInput: Input,
    UCheckbox: Checkbox,
    UButton: Button,
  }))
    app.component(name, component);
  app.mount(host);
  await vue.nextTick();
}

function input(type: string) {
  const element = host.querySelector(`input[type="${type}"]`);
  if (!(element instanceof HTMLInputElement))
    throw new Error(`Missing ${type} input`);
  return element;
}

it.each([
  undefined,
  { email: "visitor@example.test", password: "demo-public-only" },
])(
  "initializes public prefill %j without submitting or enabling keep-login",
  async (prefill) => {
    await mount(prefill);
    expect(input("email").value).toBe(prefill?.email ?? "");
    expect(input("password").value).toBe(prefill?.password ?? "");
    expect(
      host.querySelector('[role="checkbox"]')?.getAttribute("aria-checked"),
    ).toBe("false");
    expect(fetch).not.toHaveBeenCalled();
  },
);

it("keeps user edits through config changes and unrelated rerenders instead of watching prefill", async () => {
  const prefill = {
    email: "visitor@example.test",
    password: "demo-public-only",
  };
  await mount(prefill);
  input("email").value = "changed@example.test";
  input("email").dispatchEvent(new Event("input", { bubbles: true }));
  input("password").value = "changed-password";
  input("password").dispatchEvent(new Event("input", { bubbles: true }));
  prefill.email = "replacement@example.test";
  metaTitle.value = "Another title";
  await vue.nextTick();
  expect(input("email").value).toBe("changed@example.test");
  expect(input("password").value).toBe("changed-password");
  expect(fetch).not.toHaveBeenCalled();
});

/** Fills the form, submits it and waits for its validation. */
async function submit(email: string, password: string) {
  input("email").value = email;
  input("email").dispatchEvent(new Event("input", { bubbles: true }));
  input("password").value = password;
  input("password").dispatchEvent(new Event("input", { bubbles: true }));
  host
    .querySelector("form")
    ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve));
  return (
    host.textContent?.match(/dms\.field_errors\.(?:required|invalid_email)/g) ??
    []
  );
}

it.each([
  ["", "", ["dms.field_errors.required", "dms.field_errors.required"]],
  ["nope", "  ", ["dms.field_errors.invalid_email"]],
  ["ada@example.test", "", ["dms.field_errors.required"]],
])(
  "refuses %j with the password %j and sends nothing (fails when a field loses its rule, or a password of spaces counts as empty)",
  async (email, password, messages) => {
    await mount();
    expect(await submit(email, password)).toEqual(messages);
    expect(fetch).not.toHaveBeenCalled();
  },
);

it("sends the address and the password as typed (fails when the form sends anything before its rules pass, or trims a password)", async () => {
  fetch.mockReturnValue(new Promise(() => undefined));
  await mount();
  expect(await submit("ada@example.test", " s3cret ")).toEqual([]);
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/auth/login", {
    method: "POST",
    body: { email: "ada@example.test", password: " s3cret " },
  });
});

/** The verdicts the sign-in page shares with every other form, which checks an address with zod. */
const ADDRESSES: ReadonlyArray<readonly [address: string, accepted: boolean]> =
  [
    ["ada@example.com", true],
    ["ADA@EXAMPLE.CO.UK", true],
    ["o'neil+dms_1-x@mail-1.example.io", true],
    ["'@example.com", false],
    ["ada.@example.com", false],
    [".ada@example.com", false],
    ["ada..b@example.com", false],
    ["ada@example", false],
    ["ada@example.c", false],
    ["ada@example.c0m", false],
    ["ada@-example.com", false],
    ["ada@exam_ple.com", false],
    ["ada@@example.com", false],
    ["ad\u00E9@example.com", false],
    ["ada@example.\u212Aom", false],
    ["ada", false],
  ];

it.each(ADDRESSES)(
  "answers for the address %j what zod's email rule does (fails when the sign-in page accepts an address other forms refuse, or the reverse)",
  async (address, accepted) => {
    fetch.mockReturnValue(new Promise(() => undefined));
    await mount();
    expect(await submit(address, "x")).toEqual(
      accepted ? [] : ["dms.field_errors.invalid_email"],
    );
    expect(fetch).toHaveBeenCalledTimes(accepted ? 1 : 0);
    expect(z.string().email().safeParse(address).success).toBe(accepted);
  },
);
