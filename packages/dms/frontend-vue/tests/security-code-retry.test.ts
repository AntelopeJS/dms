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
import SecurityCodeModal from "../layers/dms-layout/app/entries/components/pages/settings/security/SecurityCodeModal";
import SecurityTotpSetupModal from "../layers/dms-layout/app/entries/components/pages/settings/security/SecurityTotpSetupModal";
import {
  installAuthSettingsRuntime,
  PinInput,
} from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";

const CONFIRM = "page.settings.security.totp.submit";
const Modal = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", [slots.body?.(), slots.footer?.()]),
});
const Button = defineComponent({
  props: { label: String },
  setup: (props) => () => h("button", { type: "button" }, props.label),
});

const send = vi.fn();
let app: App;
let host: HTMLDivElement;

async function flush(): Promise<void> {
  for (let tick = 0; tick < 4; tick++) await nextTick();
}

beforeEach(() => {
  installAuthSettingsRuntime();
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (message: string) => message,
  }));
  send.mockReset();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

const DIALOGS: { name: string; dialog: Component }[] = [
  { name: "a code", dialog: SecurityCodeModal },
  { name: "an authenticator app's first code", dialog: SecurityTotpSetupModal },
];

it.each(DIALOGS)(
  "sends $name again on each Confirm while its requests fail",
  async ({ dialog }) => {
    const loading = ref(false);
    app = createApp({
      render: () =>
        h(dialog, {
          open: true,
          title: "",
          description: "",
          icon: "",
          codeLabel: "",
          confirmLabel: CONFIRM,
          account: "",
          setup: { manualKey: "", otpAuthUrl: "", qrCode: "" },
          loading: loading.value,
          onConfirm: async (code: string) => {
            send(code);
            loading.value = true;
            await flush();
            loading.value = false;
          },
        }),
    });
    app.component("UModal", Modal);
    app.component("UButton", Button);
    app.component("UPinInput", PinInput);
    for (const name of ["DmsIconWell", "UIcon", "UKbd"])
      app.component(name, () => null);
    app.mount(host);

    const code = defined(
      host.querySelector<HTMLInputElement>('[data-testid="code"]'),
    );
    code.value = "123456";
    code.dispatchEvent(new Event("input"));
    await flush();
    await flush();
    for (let press = 0; press < 2; press++) {
      defined(
        [...host.querySelectorAll("button")].find(
          ({ textContent }) => textContent === CONFIRM,
        ),
      ).click();
      await flush();
      await flush();
    }
    expect(send.mock.calls).toEqual([["123456"], ["123456"], ["123456"]]);
  },
);
