import { defu } from "defu";
import { afterEach, beforeEach, vi } from "vitest";
import {
  type App,
  type Component,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
} from "vue";
import { createI18n } from "vue-i18n";
import coreEn from "../../layers/dms-core/app/entries/i18n/locales/core-en-GB.json";
import coreFr from "../../layers/dms-core/app/entries/i18n/locales/core-fr-FR.json";
import uiEn from "../../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import uiFr from "../../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import type { IdentifierRule } from "../../layers/dms-ui/app/entries/utils/legalIdentifier";
import { provideControlField } from "./control-field";

type ControlInputProps =
  IdentifierRule | { defaultCountry?: string; requiredPrefix?: boolean };

/** Shared en-GB / fr-FR i18n instance for formatted control input tests. */
export function createControlI18n() {
  return createI18n({
    legacy: false,
    locale: "en-GB",
    fallbackLocale: "en-GB",
    messages: { "en-GB": defu(uiEn, coreEn), "fr-FR": defu(uiFr, coreFr) },
  });
}

/** Flushes four Vue microtask ticks so watchers and validators settle. */
export async function flushControl(): Promise<void> {
  for (let tick = 0; tick < 4; tick++) await nextTick();
}

/** Builds a field harness for a formatted `UInput`-backed control component. */
export function createControlInputHarness(
  fieldName: string,
  inputAttribute: string,
) {
  const i18n = createControlI18n();
  const model = ref<string | null | undefined>();
  const reported = new Map<string, string | undefined>();
  let emitType: (text: string) => void = () => {};
  let emitBlur: () => void = () => {};
  let app: App | undefined;
  let host: HTMLDivElement;

  const UInputStub = defineComponent({
    props: { modelValue: { type: String, default: "" } },
    emits: ["update:modelValue", "blur"],
    setup(props, { emit }) {
      emitType = (text) => emit("update:modelValue", text);
      emitBlur = () => emit("blur");
      return () =>
        h("input", { value: props.modelValue, [inputAttribute]: "" });
    },
  });

  beforeEach(() => {
    vi.stubGlobal("useI18n", () => i18n.global);
    i18n.global.locale.value = "en-GB";
    model.value = undefined;
    reported.clear();
    host = document.createElement("div");
    document.body.append(host);
  });

  afterEach(() => {
    app?.unmount();
    host.remove();
    vi.unstubAllGlobals();
  });

  async function mount(
    component: Component,
    props: ControlInputProps,
    register?: (mountedApp: App) => void,
  ): Promise<void> {
    const Field = defineComponent({
      setup: () => () =>
        h(component, {
          ...props,
          modelValue: model.value,
          "onUpdate:modelValue": (value: string | null | undefined) => {
            model.value = value;
          },
        }),
    });
    app = createApp(Field);
    provideControlField(app, fieldName, reported, `field-${fieldName}`);
    app.component("UInput", UInputStub);
    register?.(app);
    app.mount(host);
    await flushControl();
  }

  return {
    i18n,
    model,
    reported,
    host: () => host,
    shown: () =>
      host.querySelector<HTMLInputElement>(`[${inputAttribute}]`)?.value,
    type: (text: string) => emitType(text),
    blur: () => emitBlur(),
    mount,
  };
}
