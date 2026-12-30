import { defineComponent, h, nextTick, ref } from "vue";
import { vi } from "vitest";
import { installAuthSettingsRuntime } from "./auth-settings-runtime";

export const SecurityPanelPassthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", [slots.label?.(), slots.default?.(), slots.meta?.()]),
});

export const SecurityCollapsible = defineComponent({
  props: { open: Boolean },
  setup:
    (props, { slots }) =>
    () =>
      h("div", props.open ? slots.content?.() : []),
});

export async function flushSecurityPanel(): Promise<void> {
  for (let tick = 0; tick < 4; tick++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

export function installSecurityPanelRuntime(): void {
  installAuthSettingsRuntime();
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en"),
  }));
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (message: string) => message,
  }));
}
