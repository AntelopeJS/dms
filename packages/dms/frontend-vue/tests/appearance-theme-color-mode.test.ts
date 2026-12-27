// @vitest-environment jsdom
import {
  type App,
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppearanceTheme from "../layers/dms-layout/app/entries/components/pages/settings/theme/AppearanceTheme";
import {
  useForcedColorMode,
  useForcedColorModeReason,
} from "../layers/dms-layout/app/composables/general/useForcedColorMode";
import { providePageHeaderActions } from "../layers/dms-ui/app/composables/layout/usePageHeaderActions";
import { supportColorModes } from "./fixtures/dms-design";

const colorMode = ref("system");
const route = reactive({ path: "/settings/appearance" });
let restoreColorModes: (() => void) | undefined;
let app: App | undefined;
let host: HTMLDivElement;

const RadioRow = defineComponent({
  props: {
    modelValue: { type: String, required: true },
    name: { type: String, required: true },
    value: { type: String, required: true },
    disabled: { type: Boolean, default: false },
  },
  emits: ["update:modelValue"],
  setup:
    (props, { emit }) =>
    () =>
      h("input", {
        type: "radio",
        name: props.name,
        value: props.value,
        checked: props.modelValue === props.value,
        disabled: props.disabled,
        onChange: () => emit("update:modelValue", props.value),
      }),
});

beforeEach(() => {
  colorMode.value = "system";
  route.path = "/settings/appearance";
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useColorModePreference", () => colorMode);
  vi.stubGlobal("useInterfaceScale", () => ref("normal"));
  vi.stubGlobal(
    "useDmsCookie",
    <Value>(_name: string, options: { default: () => Value }) =>
      ref(options.default()),
  );
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useForcedColorMode", useForcedColorMode);
  vi.stubGlobal("useForcedColorModeReason", useForcedColorModeReason);
  host = document.createElement("div");
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  restoreColorModes?.();
  restoreColorModes = undefined;
  vi.unstubAllGlobals();
});

function mount(): void {
  app = createApp(AppearanceTheme);
  app.component("DmsRadioRow", RadioRow);
  app.mount(host);
}

function tiles(): Record<string, { checked: boolean; disabled: boolean }> {
  return Object.fromEntries(
    [...host.querySelectorAll<HTMLInputElement>("input[type=radio]")].map(
      ({ value, checked, disabled }) => [value, { checked, disabled }],
    ),
  );
}

describe("the color mode tiles of a design system that supports one mode", () => {
  it.each([
    { modes: ["dark"] as const, picked: "dark", chosen: "light" },
    { modes: ["light"] as const, picked: "light", chosen: "dark" },
  ])(
    "pick only $picked and disable every tile, with the reason shown, whatever the user chose (fails when the user's own choice is drawn, a tile stays enabled or the reason is missing)",
    async ({ modes, picked, chosen }) => {
      restoreColorModes = supportColorModes(modes);
      colorMode.value = chosen;
      mount();
      await nextTick();

      expect(tiles()).toEqual({
        system: { checked: false, disabled: true },
        light: { checked: picked === "light", disabled: true },
        dark: { checked: picked === "dark", disabled: true },
      });
      expect(host.textContent).toContain(
        `page.settings.appearance.mode_fixed_${picked}`,
      );
    },
  );

  it("keeps the user's choice, every tile enabled and no reason, when the design system supports both modes (fails when a tile is disabled or the reason shows without a fixed mode)", async () => {
    colorMode.value = "light";
    mount();
    await nextTick();

    expect(tiles()).toEqual({
      system: { checked: false, disabled: false },
      light: { checked: true, disabled: false },
      dark: { checked: false, disabled: false },
    });
    expect(host.textContent).not.toContain("mode_fixed");
  });
});

it("says in the page header that changes save instantly, on each visit (fails when only the first visit under a layout says so)", async () => {
  await import("../layers/dms-ui/app/components/save-bar/InstantSaveBadge.vue");
  const isPageShown = ref(true);
  const SettingsLayout = defineComponent({
    setup() {
      const { actions } = providePageHeaderActions();
      return () => [
        h("header", [actions.value?.()]),
        isPageShown.value ? h(AppearanceTheme) : h("main"),
      ];
    },
  });
  app = createApp(SettingsLayout);
  app.component("DmsRadioRow", RadioRow);
  app.component("UIcon", () => null);
  app.mount(host);
  const badge = () => host.querySelector("header [data-instant-save-badge]");

  await vi.waitFor(() => expect(badge()).not.toBeNull());
  isPageShown.value = false;
  await vi.waitFor(() => expect(badge()).toBeNull());
  isPageShown.value = true;
  await vi.waitFor(() => expect(badge()).not.toBeNull());
});
