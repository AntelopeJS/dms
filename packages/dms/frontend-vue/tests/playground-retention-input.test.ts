// @vitest-environment jsdom
/**
 * The playground's custom form input for a retention: it asks before each
 * save that goes below the retention the server last accepted.
 *
 * @packageDocumentation
 */
import { createApp, h, nextTick, ref } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FORM_HANDLE_KEY } from "../layers/dms-ui/app/entries/composables/form/enclosingForm";
import { interpolateUrl } from "../layers/dms-core/app/utils/url-interpolation";
import { FormEvents } from "../layers/dms-ui/app/composables/form/types/events";
import type { FormValidator } from "../layers/dms-ui/app/composables/form/types/validation";

const asked: string[] = [];

let unmount: (() => void) | undefined;

beforeEach(() => {
  asked.length = 0;
  vi.stubEnv("SSR", false);
  vi.stubGlobal("useRegionalFormat", () => ({ formatNumber: String }));
  vi.stubGlobal("useI18n", () => ({ t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("interpolateUrl", interpolateUrl);
  vi.stubGlobal("useConfirm", () => ({ confirm: async () => true }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async (url: string) => {
      asked.push(url);
      return { title: "Delete older history?" };
    },
  }));
});

afterEach(() => {
  unmount?.();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** The input in a form that stored `days`; `save` types a value and saves, `accepts` is the server's answer. */
async function mountRetention(days: number) {
  const { default: RetentionInput } =
    await import("../../playground/frontend-vue/app/components/form/RetentionInput.vue");
  const model = ref(days);
  const validators = new Set<FormValidator>();
  let accepts = true;
  const submit = async () => {
    if (![...validators].every((validator) => validator()) || !accepts) return;
    window.dispatchEvent(new CustomEvent(FormEvents.SUBMIT_SUCCESS));
  };
  const app = createApp({
    render: () =>
      h(RetentionInput, {
        id: "retentionDays",
        confirmUrl: "/lower?days={{row.days}}",
        modelValue: model.value,
        "onUpdate:modelValue": (value?: number | null) => {
          model.value = value ?? 0;
        },
      }),
  });
  app.component("UButton", () => null);
  app.component("UInputNumber", () => null);
  app.provide(FORM_HANDLE_KEY, {
    submit,
    registerValidator: (validator) => {
      validators.add(validator);
      return () => validators.delete(validator);
    },
    revealField: async () => {},
  });
  app.mount(document.createElement("div"));
  unmount = () => app.unmount();
  return async (value: number, isAccepted = true) => {
    accepts = isAccepted;
    model.value = value;
    await nextTick();
    await submit();
    await new Promise((resolve) => setTimeout(resolve));
  };
}

it("asks each time a save lowers the retention (fails when a value confirmed once is never asked again)", async () => {
  const save = await mountRetention(28);
  await save(14);
  await save(28);
  await save(14);
  expect(asked).toEqual(["/lower?days=14", "/lower?days=14"]);
});

it("compares with the retention the server accepted (fails when a refused save counts as saved, or an accepted one does not)", async () => {
  const save = await mountRetention(28);
  await save(14, false);
  await save(21);
  expect(asked).toEqual(["/lower?days=14", "/lower?days=21"]);
  asked.length = 0;

  await save(7);
  await save(14);
  expect(asked).toEqual(["/lower?days=7"]);
});
