// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { type Component, defineComponent, h, nextTick } from "vue";
import Form from "@nuxt/ui/components/Form.vue";
import FormField from "@nuxt/ui/components/FormField.vue";
import Input from "@nuxt/ui/components/Input.vue";
import SelectMenu from "@nuxt/ui/components/SelectMenu.vue";
import { registerDmsComponent } from "#dms/frontend-module";
import {
  computeResetState,
  snapshotFormState,
} from "../layers/dms-ui/app/composables/form/useForm";
import type { FormField as DmsFormField } from "../layers/dms-ui/app/composables/form/types/field";
import { defined } from "./helpers/defined";
import { host, mountForm, t } from "./helpers/form-runtime";

describe("computeResetState", () => {
  it("restores every field to its initial value", () => {
    const state = { title: "edited", count: 5 };
    const initialValues = { title: "original", count: 1 };

    expect(computeResetState(state, initialValues)).toEqual({
      title: "original",
      count: 1,
    });
  });

  it("skips internal watch state keys instead of throwing", () => {
    const state = {
      disabledFields: new Set<string>(),
      hiddenFields: new Set<string>(),
      title: "edited",
    };
    const initialValues = { title: "original" };

    expect(computeResetState(state, initialValues)).toEqual({
      title: "original",
    });
  });

  it("clears fields that have no initial value", () => {
    const state = { title: "typed into a blank form" };

    expect(computeResetState(state, {})).toEqual({ title: undefined });
  });

  it("returns deep clones detached from the initial values", () => {
    const initialValues = { tags: ["a", "b"] };
    const result = computeResetState({ tags: ["c"] }, initialValues);

    expect(result.tags).toEqual(["a", "b"]);
    expect(result.tags).not.toBe(initialValues.tags);
  });
});

describe("snapshotFormState", () => {
  it("captures current values without the internal watch keys", () => {
    const state = {
      disabledFields: new Set<string>(["a"]),
      hiddenFields: new Set<string>(),
      title: "saved",
    };

    expect(snapshotFormState(state)).toEqual({ title: "saved" });
  });

  it("detaches the snapshot from mutable state values", () => {
    const localized = { fr: "Bonjour", en: "Hello" };
    const snapshot = snapshotFormState({ title: localized });

    localized.fr = "Salut";

    expect(snapshot.title).toEqual({ fr: "Bonjour", en: "Hello" });
    expect(snapshot.title).not.toBe(localized);
  });
});

describe("Discard after a control refused what was typed", () => {
  async function settle() {
    for (let tick = 0; tick < 10; tick++) {
      await new Promise((resolve) => setTimeout(resolve));
      await nextTick();
    }
  }

  const SaveBar = defineComponent({
    emits: ["discard"],
    setup:
      (_, { emit }) =>
      () =>
        h("button", {
          type: "button",
          "data-discard": "",
          onClick: () => emit("discard"),
        }),
  });

  async function openForm(field: DmsFormField, control: Component) {
    const { default: Repeater } =
      await import("../layers/dms-ui/app/components/form/components/InputRepeater.vue");
    const authFetch = vi.fn(async () => ({}));
    vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
    vi.stubGlobal("useEventedAction", () => ({
      execute: (send: () => Promise<object>) => send(),
    }));
    vi.stubGlobal("useApiErrorPresenter", () => ({ presentError: vi.fn() }));
    vi.stubGlobal("useI18n", () => ({
      t,
      te: () => true,
      locale: { value: "en" },
      locales: { value: [] },
    }));
    vi.stubGlobal("resolveDmsComponent", () => control);
    registerDmsComponent("dms-input-text", Input);
    await mountForm({ fields: [field] }, undefined, (app) => {
      app.component("UForm", Form);
      app.component("UFormField", FormField);
      app.component("UInput", Input);
      app.component("USelectMenu", SelectMenu);
      app.component("DmsInputRepeater", Repeater);
      app.component("DmsSaveBar", SaveBar);
    });
    await settle();
    return authFetch;
  }

  const input = (selector: string) =>
    defined(host.querySelector<HTMLInputElement>(selector));

  async function type(selector: string, text: string) {
    input(selector).value = text;
    input(selector).dispatchEvent(new Event("input"));
    input(selector).dispatchEvent(new FocusEvent("blur"));
    await settle();
  }

  async function submit() {
    defined(host.querySelector("form")).dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await settle();
  }

  async function discard() {
    defined(host.querySelector<HTMLElement>("[data-discard]")).click();
    await settle();
  }

  it("lets the form submit the phone number it put back", async () => {
    const { default: InputPhone } =
      await import("../layers/dms-ui/app/components/form/components/InputPhone.vue");
    const authFetch = await openForm(
      {
        id: "phone",
        type: "phone",
        defaultValue: "+32494669443",
        component: {
          componentName: "dms-input-phone",
          options: { defaultCountry: "BE" },
        },
      },
      InputPhone,
    );
    await type("input[type=tel]", "12");
    await submit();
    expect(authFetch).not.toHaveBeenCalled();

    await discard();
    expect(input("input[type=tel]").value).toBe("+32 494 66 94 43");
    await submit();
    expect(authFetch).toHaveBeenCalledOnce();
  });

  it("shows the key-value pairs it put back and submits them", async () => {
    const { default: KeyValue } =
      await import("../layers/dms-ui/app/components/form/components/KeyValue.vue");
    const authFetch = await openForm(
      {
        id: "headers",
        type: "key_value",
        defaultValue: { a: "1", b: "2" },
        component: {
          componentName: "dms-key-value",
          options: {
            value: { component: { componentName: "dms-input-text" } },
          },
        },
      },
      KeyValue,
    );
    await type("[id='headers.1.key']", "a");
    await submit();
    expect(authFetch).not.toHaveBeenCalled();

    await discard();
    expect(input("[id='headers.1.key']").value).toBe("b");
    await submit();
    expect(authFetch).toHaveBeenCalledOnce();
  });
});
