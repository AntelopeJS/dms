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
  type ApiAnswer,
  browserRuntime,
  stubApiData,
} from "./helpers/api-data-runtime";
import { installAuthSettingsRuntime } from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";

const SECURITY = "/dms/pages/settings/user/security";
const DONE = {
  count: 1,
  sessionHandoff: {
    endpoint: "/api/auth/session-handoff",
    payload: { token: "handoff" },
  },
};
const reads = new Map<string, ApiAnswer>([
  [
    SECURITY,
    { hasPassword: false, activeSessions: 2, twoFactor: { methods: [] } },
  ],
  [
    `${SECURITY}/providers`,
    ["github", "google"].map((id) => ({
      id,
      name: id,
      icon: "i-ph-plugs",
      email: "a@example.test",
      linkedAt: "2026-10-06T10:00:00.000Z",
    })),
  ],
  [
    `${SECURITY}/sessions`,
    ["current", "other"].map((_id) => ({
      _id,
      lastActiveAt: "2026-10-06T10:00:00.000Z",
      isCurrent: _id === "current",
    })),
  ],
]);

const authFetch = vi.fn(async (url: string, options?: { method?: string }) =>
  options?.method ? DONE : reads.get(url),
);
const addToast = vi.fn((_toast: { title: string }) => ({ id: "toast" }));
let app: App | undefined;
let host: HTMLDivElement;

const Slots = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h(
        "div",
        Object.values(slots).map((slot) => slot?.()),
      ),
});
const Button = defineComponent({
  props: { label: String },
  setup: (props) => () => h("button", { type: "button" }, props.label),
});
const Modal = defineComponent({
  props: { open: Boolean },
  setup:
    (props, { slots }) =>
    () =>
      props.open ? h("div", { role: "dialog" }, slots.footer?.()) : null,
});

async function flush(): Promise<void> {
  for (let tick = 0; tick < 6; tick++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

async function mount(component: Component): Promise<void> {
  app = createApp(component);
  browserRuntime(app);
  for (const name of ["DmsSectionPanel", "DmsFieldRow", "DmsListRow"])
    app.component(name, Slots);
  for (const name of ["UBadge", "DmsStatusPill", "UIcon", "DmsIconWell"])
    app.component(name, () => null);
  app.component("UButton", Button);
  app.component("UModal", Modal);
  app.mount(host);
  await flush();
}

async function click(label: string): Promise<void> {
  const button = [...host.querySelectorAll("button")].find(
    ({ textContent }) => textContent === label,
  );
  defined(button).click();
  await flush();
}

beforeEach(() => {
  installAuthSettingsRuntime();
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en"),
    te: () => false,
  }));
  vi.stubGlobal("useToast", () => ({ add: addToast }));
  vi.stubGlobal("useDmsUserSession", () => ({
    session: ref({ accountId: "account" }),
    user: ref(null),
    fetch: async () => {},
  }));
  vi.stubGlobal("$fetch", vi.fn().mockRejectedValue({ statusCode: 502 }));
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (message: string) => message,
  }));
  stubApiData(authFetch);
  authFetch.mockClear();
  addToast.mockClear();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

it("says the other sessions were signed out, and that this device must sign in again, when only its handoff fails", async () => {
  const { default: SecuritySessions } =
    await import("../layers/dms-layout/app/entries/components/pages/settings/security/SecuritySessions");
  await mount(SecuritySessions);
  await click("page.settings.security.sessions.sign_out_others");
  await click("page.settings.security.sessions.confirm_submit");
  expect(addToast.mock.calls.map(([{ title }]) => title)).toEqual([
    "page.settings.security.sessions.signed_out_others",
    "error.session_expired",
  ]);
  expect(host.querySelector("[role=dialog]")).toBeNull();
});

it("says a provider was unlinked, and that this device must sign in again, when only its handoff fails", async () => {
  const { default: SecurityProviders } =
    await import("../layers/dms-layout/app/entries/components/pages/settings/security/SecurityProviders");
  await mount(SecurityProviders);
  await click("page.settings.security.providers.unlink");
  expect(addToast.mock.calls.map(([{ title }]) => title)).toEqual([
    "page.settings.security.providers.unlinked",
    "error.session_expired",
  ]);
});
