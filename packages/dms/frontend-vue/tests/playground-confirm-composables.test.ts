// @vitest-environment jsdom
/**
 * The playground's `useConfirm` demo: its "Last result" line shows what the
 * dialog resolved to and the values its fields sent.
 *
 * @packageDocumentation
 */
import { createApp, defineComponent, h, nextTick } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  ConfirmOptions,
  ConfirmValues,
} from "../layers/dms-ui/app/composables/confirm/types";
import { UButton } from "./helpers/mockup-ui-stubs";
import { defined } from "./helpers/defined";

const VALUES: ConfirmValues = { email: "ada@acme.test" };
const Labelled = defineComponent({
  props: { label: { type: String, default: undefined } },
  setup: (props) => () => h(UButton, () => props.label),
});

let unmount: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("useAuthFetch", () => ({}));
  vi.stubGlobal("useI18n", () => ({ t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useConfirm", () => ({
    confirm: async (options: ConfirmOptions) => {
      await options.onConfirm?.(VALUES);
      return true;
    },
  }));
});

afterEach(() => {
  unmount?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps the submitted values on screen once the dialog resolved (fails when the outcome overwrites them)", async () => {
  const { default: FormConfirmComposables } =
    await import("../../playground/frontend-vue/app/components/form/FormConfirmComposables.vue");
  const host = document.createElement("div");
  const app = createApp({ render: () => h(FormConfirmComposables) });
  app.component("UButton", Labelled);
  app.component("UCheckbox", () => null);
  app.component("DmsSectionHeader", () => null);
  app.component("DmsCodeSnippet", () => null);
  app.mount(host);
  unmount = () => app.unmount();
  const press = async (label: string) => {
    defined(
      [...host.querySelectorAll("button")].find(
        (button) => button.textContent === label,
      ),
    ).click();
    await vi.runAllTimersAsync();
    await nextTick();
  };

  await press("Fields");
  expect(host.textContent).toContain("fields → confirmed (true)");
  expect(host.textContent).toContain(JSON.stringify(VALUES));

  await press("Focus on cancel");
  expect(host.textContent).toContain("initialFocus → confirmed (true)");
  expect(host.textContent).not.toContain(JSON.stringify(VALUES));
});
