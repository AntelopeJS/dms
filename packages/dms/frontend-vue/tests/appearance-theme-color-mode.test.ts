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
import AppearanceTheme from "../layers/dms-layout/app/build/components/pages/settings/theme/AppearanceTheme.vue";
import {
  useForcedColorMode,
  useForcedColorModeReason,
} from "../layers/dms-layout/app/composables/general/useForcedColorMode";
import { supportColorModes } from "./fixtures/dms-design";

const colorMode = ref("system");
const route = reactive({ path: "/settings/appearance" });
let restoreColorModes: (() => void) | undefined;
let app: App | undefined;
let host: HTMLDivElement;

/** The `DmsRadioRow` of the Vue layer, drawn as the native radio it wraps. */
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

/** What each color-mode tile shows: whether it is picked and whether it is disabled, by value. */
function tiles(): Record<string, [boolean, boolean]> {
  return Object.fromEntries(
    [...host.querySelectorAll<HTMLInputElement>("input[type=radio]")].map(
      (input) => [input.value, [input.checked, input.disabled]],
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
        system: [false, true],
        light: [picked === "light", true],
        dark: [picked === "dark", true],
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
      system: [false, false],
      light: [true, false],
      dark: [false, false],
    });
    expect(host.textContent).not.toContain("mode_fixed");
  });
});
