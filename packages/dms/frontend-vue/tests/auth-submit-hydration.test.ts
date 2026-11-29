// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as vue from "vue";
import Form from "@nuxt/ui/components/Form.vue";
import FormField from "@nuxt/ui/components/FormField.vue";
import Input from "@nuxt/ui/components/Input.vue";
import Checkbox from "@nuxt/ui/components/Checkbox.vue";
import Button from "@nuxt/ui/components/Button.vue";
import { engine, hydrate, serverRender } from "./helpers/api-data-runtime";
import Login from "../layers/dms-auth/app/custom-pages/auth/login.vue";

const fetch = vi.fn();
let app: vue.App | undefined;

beforeEach(() => {
  fetch.mockReset();
  for (const [name, value] of Object.entries({ ...vue, ...engine }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("$fetch", fetch);
  vi.stubGlobal("useHomepage", () => "/");
  vi.stubGlobal("useAuthLinks", () => ({ links: vue.ref([]) }));
  vi.stubGlobal("useSystemState", () => ({ metaTitle: vue.ref("") }));
  vi.stubGlobal("useOAuthErrorToast", () => {});
  vi.stubGlobal("isFromAccountsList", () => false);
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

function register(application: vue.App) {
  application.runWithContext(() => {
    engine.useDmsRuntimeConfig().public.dms = { baseURL: "https://api.test" };
    engine.updateDmsAppConfig([
      { module: "login-test", config: { ui: { icons: {} }, branding: {} } },
    ]);
  });
  application.config.globalProperties.$t = (key: string) => key;
  for (const [name, component] of Object.entries({
    UForm: Form,
    UFormField: FormField,
    UInput: Input,
    UCheckbox: Checkbox,
    UButton: Button,
  }))
    application.component(name, component);
}

const submitButton = (root: ParentNode) =>
  root.querySelector<HTMLButtonElement>('button[type="submit"]');

it("renders the sign-in button inert until the browser hydrates the form, then lets it submit (fails when a submit before hydration posts the page's URL natively, which answers a bare 404)", async () => {
  vi.stubEnv("SSR", true);
  const { html, payload } = await serverRender(Login, register);
  vi.stubEnv("SSR", false);
  const served = document.createElement("div");
  served.innerHTML = html;
  expect(html).toContain('method="post"');
  expect(submitButton(served)?.disabled).toBe(true);

  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const hydrated = hydrate(Login, html, payload, register);
  app = hydrated.app;
  await vue.nextTick();

  expect(submitButton(hydrated.container)?.disabled).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  expect(
    warn.mock.calls.filter((call) => /hydration/i.test(String(call[0]))),
  ).toEqual([]);
  vi.unstubAllEnvs();
});

it("renders the keep-me-signed-in checkbox without a hidden form input (fails when the checkbox carries a field name, which makes reka-ui render a visually hidden input whose inline style the browser normalises differently from the server: a hydration mismatch on every sign-in page load)", async () => {
  vi.stubEnv("SSR", true);
  const { html } = await serverRender(Login, register);
  vi.stubEnv("SSR", false);
  expect(html).toContain('role="checkbox"');
  expect(html).not.toMatch(/<input[^>]+name="keep_login"/);
});
