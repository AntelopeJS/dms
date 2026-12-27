// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import { installAuthSettingsRuntime } from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";

const { default: AccountsPage } =
  await import("../layers/dms-auth/app/custom-pages/auth/accounts.vue");

const toast = vi.fn();
const presentError = vi.fn();
const fetchApi = vi.fn();
const unhandled = vi.fn();
let app: App;
let host: HTMLDivElement;

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("span", slots.default?.()),
});
const Button = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("button", slots.default?.()),
});

beforeEach(() => {
  localStorage.setItem(
    "antelopejs-accounts",
    JSON.stringify([
      {
        accountId: "account-other",
        userId: "user-other",
        email: "other@example.com",
        name: "Other",
        lastUsed: "2026-01-01T00:00:00.000Z",
      },
    ]),
  );
  installAuthSettingsRuntime();
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useToast", () => ({ add: toast }));
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
  vi.stubGlobal("useHomepage", () => "/");
  vi.stubGlobal("useDmsUserSession", () => ({
    user: ref({ _id: "user-me", email: "me@example.com", name: "Me" }),
    session: ref({ accountId: "account-me" }),
    fetch: vi.fn(),
  }));
  vi.stubGlobal("$fetch", fetchApi);
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

it("tells the user when an account could not be removed", async () => {
  fetchApi.mockImplementation(async (url: string) => {
    if (url === "/auth/validate-account") return { valid: true };
    throw Object.assign(new Error("Bad Gateway"), { statusCode: 502 });
  });
  app = createApp(AccountsPage);
  app.config.globalProperties.$t = (key: string) => key;
  app.config.errorHandler = unhandled;
  for (const name of [
    "UIcon",
    "UAvatar",
    "UBadge",
    "USkeleton",
    "DmsClientOnly",
  ])
    app.component(name, Passthrough);
  app.component("DmsRowButton", Button);
  app.component("UButton", Button);
  app.mount(host);
  await nextTick();

  defined(
    host.querySelector<HTMLButtonElement>(
      '[aria-label="page.accounts.remove_account"]',
    ),
  ).click();
  await new Promise((resolve) => setTimeout(resolve, 20));

  expect(fetchApi).toHaveBeenCalledWith(
    "/auth/remove-account",
    expect.anything(),
  );
  expect(toast).not.toHaveBeenCalled();
  expect({
    presented: presentError.mock.calls.length,
    unhandled: unhandled.mock.calls.length,
  }).toEqual({ presented: 1, unhandled: 0 });
});
