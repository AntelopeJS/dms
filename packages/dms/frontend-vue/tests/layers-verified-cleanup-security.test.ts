// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, ref, type App } from "vue";
import { createI18n } from "vue-i18n";
import SecurityEmail from "../layers/dms-layout/app/entries/components/pages/settings/security/SecurityEmail";
import SecurityPassword from "../layers/dms-layout/app/entries/components/pages/settings/security/SecurityPassword";
import SecurityCodeModal from "../layers/dms-layout/app/entries/components/pages/settings/security/SecurityCodeModal";
import {
  passwordSchema,
  usePasswordStrength,
} from "../layers/dms-ui/app/composables/usePasswordStrength";
import { browserRuntime, stubApiData } from "./helpers/api-data-runtime";
import {
  flushSecurityPanel as flush,
  installSecurityPanelRuntime,
  SecurityCollapsible,
  SecurityPanelPassthrough,
} from "./helpers/security-panel-runtime";
import { defined } from "./helpers/defined";

interface MessageTree {
  readonly [key: string]: string | MessageTree;
}

const authCatalogs = import.meta.glob<MessageTree>(
  "../layers/dms-auth/i18n/locales/auth-*.json",
  { eager: true, import: "default" },
);

function authLocaleMessages(locale: string): MessageTree {
  const entry = Object.entries(authCatalogs).find(([path]) =>
    path.endsWith(`auth-${locale}.json`),
  );
  if (!entry) throw new Error(`Missing auth locale ${locale}`);
  return entry[1];
}

const ModalStub = defineComponent({
  props: { open: Boolean },
  setup:
    (props, { slots }) =>
    () =>
      props.open
        ? h("div", { "data-modal": "" }, [
            slots.header?.(),
            slots.body?.(),
            slots.footer?.(),
          ])
        : null,
});

const ButtonStub = defineComponent({
  props: { label: String, color: String },
  setup: (props) => () =>
    h(
      "button",
      { type: "button", "data-color": props.color ?? "" },
      props.label,
    ),
});

const InputStub = defineComponent({
  inheritAttrs: false,
  props: { modelValue: String },
  emits: ["update:modelValue"],
  setup: (props, { attrs, emit }) => {
    const input = ref<HTMLInputElement>();
    return () =>
      h("input", {
        ...attrs,
        ref: input,
        value: props.modelValue,
        onInput: () => emit("update:modelValue", defined(input.value).value),
      });
  },
});

function registerCommonStubs(app: App): void {
  browserRuntime(app);
  for (const name of [
    "DmsSectionPanel",
    "DmsFieldRow",
    "DmsListRow",
    "UFormField",
  ]) {
    app.component(name, SecurityPanelPassthrough);
  }
  for (const name of [
    "UBadge",
    "USkeleton",
    "UIcon",
    "DmsLink",
    "I18nT",
    "UPinInput",
    "DmsNoticeBanner",
    "UKbd",
  ]) {
    app.component(name, defineComponent({ render: () => null }));
  }
  app.component("UButton", ButtonStub);
  app.component("UInput", InputStub);
  app.component("UCollapsible", SecurityCollapsible);
  app.component("UModal", ModalStub);
}

describe("useEmailedCode translations via SecurityEmail proof flow", () => {
  let app: App | undefined;
  let host: HTMLDivElement;

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host?.remove();
    vi.unstubAllGlobals();
  });

  it.each([
    [
      "en-GB",
      "Verification code sent to your email",
      "Failed to send verification code",
    ],
    [
      "fr-FR",
      "Code de vérification envoyé par e-mail",
      "Impossible d'envoyer le code de vérification",
    ],
  ])(
    "resolves identical user-visible success and error text in %s",
    async (locale, expectedSent, expectedError) => {
      const i18n = createI18n({
        legacy: false,
        locale,
        missingWarn: false,
        fallbackWarn: false,
        messages: { [locale]: authLocaleMessages(locale) },
      });
      const addToast = vi.fn();
      const presentError =
        vi.fn<(_error: Error, options: { fallbackKey: string }) => void>();
      let emailCodeRequests = 0;

      installSecurityPanelRuntime();
      vi.stubGlobal("useI18n", () => ({
        t: (key: string) => i18n.global.t(key),
        locale: ref(locale),
      }));
      vi.stubGlobal("useToast", () => ({ add: addToast }));
      vi.stubGlobal("useApiErrorPresenter", () => ({
        resolveError: () => ({ message: "err", severity: "error" }),
        presentError,
      }));
      vi.stubGlobal("useCurrentUser", () => ({ refresh: vi.fn() }));
      stubApiData(async (url: string) => {
        if (url === "/dms/pages/settings/user/security") {
          return {
            email: "admin@example.com",
            isValidated: true,
            hasPassword: true,
            twoFactor: { methods: ["email"] },
          };
        }
        if (url === "/dms/pages/settings/user/security/email") {
          throw { statusCode: 400, data: "error.proof_code_required" };
        }
        if (url.endsWith("/two-factor/request-email-code")) {
          emailCodeRequests++;
          if (emailCodeRequests === 1) return {};
          throw new Error("network");
        }
        return {};
      });

      host = document.createElement("div");
      document.body.append(host);
      app = createApp(SecurityEmail);
      registerCommonStubs(app);
      app.component("UTooltip", SecurityPanelPassthrough);
      app.component("DmsIconWell", defineComponent({ render: () => null }));
      app.mount(host);
      await flush();

      defined(
        host.querySelector<HTMLButtonElement>("#security-email-form-trigger"),
      ).click();
      await flush();
      const email = defined(
        host.querySelector<HTMLInputElement>("#security-new-email"),
      );
      email.value = "new@example.com";
      email.dispatchEvent(new Event("input"));
      const password = defined(
        host.querySelector<HTMLInputElement>(
          "#security-email-current-password",
        ),
      );
      password.value = "secret";
      password.dispatchEvent(new Event("input"));
      await flush();

      defined(
        host.querySelector<HTMLFormElement>("#security-email-form"),
      ).dispatchEvent(new Event("submit"));
      await flush();

      const sendCodeLabel = i18n.global.t("page.settings.two_factor.send_code");
      const sendButton = defined(
        [...host.querySelectorAll<HTMLButtonElement>("button")].find(
          (button) => button.textContent === sendCodeLabel,
        ),
      );
      sendButton.click();
      await flush();
      expect(addToast).toHaveBeenCalledWith({
        title: expectedSent,
        color: "success",
      });

      sendButton.click();
      await flush();
      const fallbackKey = presentError.mock.calls[0]?.[1]?.fallbackKey;
      expect(fallbackKey).toBeDefined();
      expect(i18n.global.t(fallbackKey ?? "")).toBe(expectedError);
    },
  );
});

interface TooltipCapture {
  text: string | undefined;
  disabled: boolean;
}

describe("security component prop defaults", () => {
  let app: App | undefined;
  let host: HTMLDivElement;

  beforeEach(() => {
    installSecurityPanelRuntime();
    vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
    vi.stubGlobal("passwordSchema", passwordSchema);
    vi.stubGlobal("usePasswordStrength", usePasswordStrength);
    stubApiData(async () => ({
      hasPassword: true,
      activeSessions: 1,
      twoFactor: { methods: [] },
    }));
    host = document.createElement("div");
    document.body.append(host);
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host.remove();
    vi.unstubAllGlobals();
  });

  it("applies default undefined/error behavior when optional props are omitted", async () => {
    let tooltipProps: TooltipCapture | undefined;
    let iconWellTone: string | undefined;

    app = createApp({
      render: () =>
        h("div", [
          h(SecurityPassword),
          h(SecurityCodeModal, {
            open: true,
            title: "Verify",
            description: "Enter code",
            icon: "i-ph-shield",
            codeLabel: "Code",
            confirmLabel: "Confirm",
          }),
        ]),
    });
    app.config.globalProperties.$t = (key: string) => key;
    registerCommonStubs(app);
    app.component("UCheckbox", defineComponent({ render: () => null }));
    app.component(
      "UTooltip",
      defineComponent({
        props: { text: String, disabled: Boolean },
        setup(props, { slots }) {
          tooltipProps = { text: props.text, disabled: props.disabled };
          return () => h("div", slots.default?.());
        },
      }),
    );
    app.component(
      "DmsIconWell",
      defineComponent({
        props: { tone: String },
        setup(props) {
          iconWellTone = props.tone;
          return () => h("span");
        },
      }),
    );

    app.mount(host);
    await flush();

    expect(tooltipProps).toEqual({ text: undefined, disabled: true });
    expect(iconWellTone).toBe("error");
    const confirmButton = defined(
      [...host.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === "Confirm",
      ),
    );
    expect(confirmButton.getAttribute("data-color")).toBe("error");

    defined(
      host.querySelector<HTMLButtonElement>("#security-password-form-trigger"),
    ).click();
    await flush();
    const currentInput = defined(
      host.querySelector<HTMLInputElement>("#security-current-password"),
    );
    expect(currentInput.getAttribute("aria-invalid")).toBeNull();
    expect(currentInput.getAttribute("aria-describedby")).toBeNull();
  });
});
