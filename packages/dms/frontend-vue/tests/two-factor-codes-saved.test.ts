// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import { browserRuntime, stubApiData } from "./helpers/api-data-runtime";
import {
  installAuthSettingsRuntime,
  PinInput,
} from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";

const SECURITY = "/dms/pages/settings/user/security";
const summary = {
  email: "a@example.test",
  hasPassword: true,
  attention: [],
  attentionTones: {},
  twoFactor: { methods: ["totp"], backupCodesLeft: 4, backupCodesTotal: 10 },
};

const authFetch = vi.fn();
const toast = vi.fn(() => ({ id: "failure" }));
let app: App;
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
      props.open ? h("div", [slots.body?.(), slots.footer?.()]) : null,
});

async function flush(): Promise<void> {
  for (let tick = 0; tick < 6; tick++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

const button = (label: string) =>
  [...host.querySelectorAll("button")].find(
    ({ textContent }) => textContent === label,
  );

async function mountTwoFactor(): Promise<void> {
  const { default: SecurityTwoFactor } =
    await import("../layers/dms-layout/app/entries/components/pages/settings/security/SecurityTwoFactor");
  app = createApp(SecurityTwoFactor);
  browserRuntime(app);
  for (const name of ["DmsSectionPanel", "DmsFieldRow", "DmsListRow"])
    app.component(name, Slots);
  for (const name of [
    "DmsIconWell",
    "DmsNoticeBanner",
    "DmsStatusPill",
    "UBadge",
    "UDropdownMenu",
    "UIcon",
    "USkeleton",
  ])
    app.component(name, () => null);
  app.component("UButton", Button);
  app.component("UModal", Modal);
  app.component("UPinInput", PinInput);
  app.mount(host);
  await flush();
}

function typeCode(): void {
  const code = defined(
    host.querySelector<HTMLInputElement>('[data-testid="code"]'),
  );
  code.value = "123456";
  code.dispatchEvent(new Event("input"));
}

beforeEach(() => {
  installAuthSettingsRuntime();
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en"),
    te: () => false,
  }));
  vi.stubGlobal("useToast", () => ({ add: toast }));
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref({ _id: "user-1" }) }));
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (message: string) => message,
  }));
  stubApiData(authFetch);
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

it("records new backup codes as saved when they are acknowledged before the summary is read again", async () => {
  let isRegenerated = false;
  authFetch.mockImplementation(async (url: string) => {
    if (url === SECURITY)
      return isRegenerated ? new Promise(() => {}) : summary;
    isRegenerated = true;
    return { backupCodes: ["AAAA1111", "BBBB2222"] };
  });
  await mountTwoFactor();

  defined(button("page.settings.security.backup.regenerate")).click();
  await flush();
  typeCode();
  await vi.waitFor(() =>
    defined(button("page.settings.security.backup.acknowledge")).click(),
  );
  await flush();

  expect(authFetch).toHaveBeenCalledWith(
    `${SECURITY}/two-factor/backup-codes-saved`,
    { method: "POST" },
  );
});

it("blames the codes' renewal, not the code, when the server is down (fails when every failure reads as an invalid code)", async () => {
  authFetch.mockImplementation(async (url: string) => {
    if (url === SECURITY) return summary;
    throw new TypeError("network");
  });
  await mountTwoFactor();
  defined(button("page.settings.security.backup.regenerate")).click();
  await flush();
  typeCode();

  await vi.waitFor(() =>
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: "page.settings.two_factor.backup_regenerate_error",
      }),
    ),
  );
});
