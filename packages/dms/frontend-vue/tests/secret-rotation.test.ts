// @vitest-environment jsdom
import {
  computed,
  createApp,
  h,
  inject,
  nextTick,
  ref,
  type App,
  type Component,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Input from "@nuxt/ui/components/Input.vue";
import { fieldSavedMarker } from "../layers/dms-ui/app/entries/composables/form/fieldSaved";
import { useInstantForm } from "../layers/dms-ui/app/entries/composables/form/useInstantForm";
import type { FormField } from "../layers/dms-ui/app/composables/form/types/field";
import { FORM_FIELD_SAVED_KEY } from "../layers/dms-ui/app/composables/form/types/field-saved";
import type { FormData } from "../layers/dms-ui/app/composables/form/types/value";
import { computeResetState } from "../layers/dms-ui/app/composables/form/useForm";
import { useFormDirty } from "../layers/dms-ui/app/composables/unsaved-changes/useFormDirty";
import { defined } from "./helpers/defined";

const OLD_KEY = "sk_live_old0000619e";
const NEW_KEY = "sk_live_new00004b2d";

type FormValues = Parameters<typeof useInstantForm>[0]["state"]["value"];

describe("a field the server saved on its own", () => {
  function form() {
    const state = ref({
      name: "Acme",
      apiKey: OLD_KEY,
    });
    const initialValues = ref<FormData>({ name: "Acme", apiKey: OLD_KEY });
    const dirty = useFormDirty<FormValues>(() => ({
      ...state.value,
    }));
    const instantSave = { confirmField: vi.fn() };
    const markFieldSaved = fieldSavedMarker({
      hasField: (id) => Object.hasOwn(initialValues.value, id),
      initialValues,
      dirty,
      instantSave,
    });
    return { state, initialValues, dirty, instantSave, markFieldSaved };
  }

  it("is not a change left to save", () => {
    const { state, dirty, markFieldSaved } = form();
    state.value.apiKey = NEW_KEY;
    expect(dirty.dirty.value).toBe(true);
    markFieldSaved("apiKey", NEW_KEY);
    expect(dirty.dirty.value).toBe(false);
  });

  it("keeps the other fields' changes", () => {
    const { state, dirty, markFieldSaved } = form();
    state.value.name = "Acme Corp";
    state.value.apiKey = NEW_KEY;
    markFieldSaved("apiKey", NEW_KEY);
    expect(dirty.dirty.value).toBe(true);
    expect(dirty.baseline.value.name).toBe("Acme");
  });

  it("is what Discard puts back", () => {
    const { state, initialValues, markFieldSaved, instantSave } = form();
    state.value.apiKey = NEW_KEY;
    markFieldSaved("apiKey", NEW_KEY);
    expect(computeResetState(state.value, initialValues.value).apiKey).toBe(
      NEW_KEY,
    );
    expect(instantSave.confirmField).toHaveBeenCalledWith("apiKey", NEW_KEY);
  });

  it("leaves a control the form does not hold alone", () => {
    const { initialValues, markFieldSaved, instantSave } = form();
    markFieldSaved("rows.0.apiKey", NEW_KEY);
    expect(initialValues.value).toEqual({ name: "Acme", apiKey: OLD_KEY });
    expect(instantSave.confirmField).not.toHaveBeenCalled();
  });
});

describe("an instant form told a field was saved", () => {
  it("does not save that value again", async () => {
    vi.useFakeTimers();
    const state = ref({ apiKey: OLD_KEY });
    const fields = computed<FormField[]>(() => [
      { id: "apiKey", type: "secret", component: {} },
    ]);
    const submit = vi.fn(async () => {});
    const instant = useInstantForm({
      state,
      fields,
      isTouched: () => true,
      isFieldValid: async () => true,
      submit,
      onRefused: vi.fn(),
    });
    instant.start();
    state.value.apiKey = NEW_KEY;
    instant.confirmField("apiKey", NEW_KEY);
    await nextTick();
    await vi.runAllTimersAsync();
    expect(submit).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe("DmsInputSecret", () => {
  let app: App | undefined;

  const ButtonStub = (props: { label?: string; onClick?: () => void }) =>
    h("button", { onClick: props.onClick }, props.label);
  const InputStub = (props: { modelValue?: string }) =>
    h("input", { value: props.modelValue });

  beforeEach(() => {
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("inject", inject);
    vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
    vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
    vi.stubGlobal("useOverlay", () => ({
      create: (
        _component: Component,
        { props }: { props: { onConfirm: () => Promise<void> } },
      ) => ({
        open: async () => {
          await props.onConfirm();
          return true;
        },
      }),
    }));
    vi.stubGlobal("useAuthFetch", () => ({
      $authFetch: vi.fn(async () => ({ value: NEW_KEY })),
    }));
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    vi.unstubAllGlobals();
  });

  async function mountSecret(
    initial: string | undefined,
    options: { rotateUrl?: string; input: Component },
    markFieldSaved = vi.fn(),
  ) {
    const { default: InputSecret } =
      await import("../layers/dms-ui/app/components/form/components/InputSecret.vue");
    const value = ref<string | null | undefined>(initial);
    app = createApp({
      render: () =>
        h(InputSecret, {
          id: "apiKey",
          rotateUrl: options.rotateUrl,
          modelValue: value.value,
          "onUpdate:modelValue": (next: string | null | undefined) => {
            value.value = next;
          },
        }),
    });
    app.provide(FORM_FIELD_SAVED_KEY, markFieldSaved);
    app.component("UInput", options.input);
    app.component("UButton", ButtonStub);
    app.component("UIcon", { render: () => h("i") });
    const host = document.createElement("div");
    app.mount(host);
    return { host, value };
  }

  it("marks the rotated secret saved in its form", async () => {
    const markFieldSaved = vi.fn();
    const { host, value } = await mountSecret(
      OLD_KEY,
      { rotateUrl: "/api/keys/rotate", input: InputStub },
      markFieldSaved,
    );

    const rotate = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === "dms.form.secret.rotate",
    );
    defined(rotate).click();
    for (let tick = 0; tick < 3; tick++) await nextTick();

    expect(value.value).toBe(NEW_KEY);
    expect(markFieldSaved).toHaveBeenCalledWith("apiKey", NEW_KEY);
  });

  it("keeps an empty secret editable while it is typed, and masks it once the field is left", async () => {
    const { host, value } = await mountSecret(undefined, { input: Input });
    const input = defined(host.querySelector("input"));
    for (const typed of ["s", "s3cret-key"]) {
      expect(input.readOnly).toBe(false);
      input.value = typed;
      input.dispatchEvent(new Event("input"));
      await nextTick();
      expect(input.value).toBe(typed);
    }
    expect(value.value).toBe("s3cret-key");

    input.dispatchEvent(new FocusEvent("blur"));
    await nextTick();
    expect(input.readOnly).toBe(true);
    expect(input.value).toMatch(/^•+-key$/);
  });

  it("masks a secret set from outside while another one is typed", async () => {
    const { host, value } = await mountSecret(undefined, { input: Input });
    const input = defined(host.querySelector("input"));
    input.value = "typed";
    input.dispatchEvent(new Event("input"));
    await nextTick();
    value.value = "stored-key";
    await nextTick();
    expect(input.readOnly).toBe(true);
    expect(input.value).not.toContain("stored");
  });
});
