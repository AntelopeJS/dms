// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import { buildFormSchema } from "@antelopejs/interface-dms/base/form-schema";
import { formJsonSchema } from "@antelopejs/interface-dms/base/internal/form-schema-components";
import { StringType } from "@antelopejs/interface-dms/base/data-types/default/numbers";
import { ImageType } from "@antelopejs/interface-dms/base/data-types/default/files";
import UForm from "@nuxt/ui/components/Form.vue";
import { registerDmsComponent } from "#dms/frontend-module";
import DmsLocalizedField from "../layers/dms-ui/app/components/form/LocalizedField.vue";
import type { FormField } from "../layers/dms-ui/app/composables/form/types/field";
import type { FormProps } from "../layers/dms-ui/app/composables/form/types/props";
import type { FormData } from "../layers/dms-ui/app/composables/form/types/value";
import { host, i18n, mountForm, t } from "./helpers/form-runtime";
import { engine } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

const Control = Vue.defineComponent({
  props: {
    id: { type: String, required: true },
    modelValue: { type: null, default: undefined },
    disabled: Boolean,
  },
  emits: ["update:modelValue"],
  setup:
    (props, { emit }) =>
    () =>
      Vue.h("input", {
        id: props.id,
        disabled: props.disabled,
        value: JSON.stringify(props.modelValue),
        onInput: (event: Event) => {
          if (event.target instanceof HTMLInputElement)
            emit("update:modelValue", JSON.parse(event.target.value));
        },
      }),
});

const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "fr", name: "French" },
  { code: "nl", name: "Dutch" },
];
const field = (id: string, extra: Partial<FormField> = {}): FormField => ({
  id,
  label: id,
  type: "string",
  component: { componentName: "dms-test-value" },
  ...extra,
});
const input = (id: string) =>
  defined(host.querySelector<HTMLInputElement>(`input[id="${id}"]`));

const saves: unknown[] = [];
let saveAnswer: Promise<{ success: boolean }>;

async function open(
  fields: FormField[],
  stored: FormData,
  schema?: FormProps["schema"],
) {
  await engine.setupFrontendModules([]);
  registerDmsComponent("dms-test-value", Control);
  const runtime = engine.createDmsFrontendRuntime();
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("resolveDmsComponent", () => Control);
  vi.stubGlobal("useI18n", () => ({
    t,
    locale: i18n.global.locale,
    locales: Vue.ref(LANGUAGES),
  }));
  vi.stubGlobal("useEventedAction", () => ({
    execute: <Result>(action: () => Promise<Result>) => action(),
  }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async (url: string, options?: { body?: FormData }) => {
      if (url !== "/api/save") return structuredClone(stored);
      saves.push(options?.body);
      return saveAnswer;
    },
  }));
  await mountForm(
    { fetchUrl: "/api/get", fields, schema },
    undefined,
    (app) => {
      engine.provideDmsFrontendRuntime(app, runtime);
      app.component("UForm", UForm);
      app.component("DmsLocalizedField", DmsLocalizedField);
      for (const name of ["UCollapsible", "UCard"])
        app.component(
          name,
          Vue.defineComponent({
            setup:
              (_, { slots }) =>
              () =>
                Vue.h("div", [slots.default?.(), slots.content?.()]),
          }),
        );
    },
  );
}

async function saveName() {
  input("name").value = JSON.stringify("Grace");
  input("name").dispatchEvent(new Event("input", { bubbles: true }));
  await Vue.nextTick();
  defined(host.querySelector("form")).dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
  await vi.waitFor(() => expect(saves).toHaveLength(1));
}

beforeEach(() => {
  saves.length = 0;
  saveAnswer = Promise.resolve({ success: true });
});

describe("a localized field whose values are not all texts", () => {
  it.each([
    [
      "a file per language",
      new ImageType(),
      { en: { key: "en.png" }, fr: { key: "fr.png" } },
    ],
    [
      "the texts beside a language left null",
      new StringType(),
      { en: "Hello", fr: null, nl: "Hallo" },
    ],
  ])("keeps %s when another field is saved", async (_, type, stored) => {
    const schema = formJsonSchema(
      buildFormSchema([
        { id: "picture", type, localized: true },
        { id: "name", type: new StringType() },
      ]),
    );
    await open(
      [field("picture", { localized: true }), field("name")],
      { picture: stored, name: "Ada" },
      schema,
    );
    expect(JSON.parse(input("picture").value)).toEqual(stored.en);
    await saveName();
    expect(saves).toEqual([{ name: "Grace" }]);
  });
});

describe("a localized field that cannot be edited", () => {
  const lock = { field: "name", in: ["Ada"] };
  it.each<[string, Partial<FormField>]>([
    ["readonly", { readonly: true }],
    ["disabledWhen", { disabledWhen: lock }],
  ])("offers no control under %s", async (_, extra) => {
    await open([field("title", { localized: true, ...extra }), field("name")], {
      title: { en: "Hello", fr: "Bonjour", nl: "Hallo" },
      name: "Ada",
    });
    expect([...host.querySelectorAll("input")].map(({ id }) => id)).toEqual([
      "name",
    ]);
    expect(host.textContent).toContain("Hello");
  });

  it("locks each language while its form saves, and keeps their controls in place", async () => {
    let answer: (body: { success: boolean }) => void = () => undefined;
    saveAnswer = new Promise((resolve) => (answer = resolve));
    await open([field("title", { localized: true }), field("name")], {
      title: { en: "Hello", fr: "Bonjour", nl: "Hallo" },
      name: "Ada",
    });
    const locks = () =>
      ["title", "title_fr", "title_nl"].map((id) => input(id).disabled);
    expect(locks()).toEqual([false, false, false]);
    await saveName();
    expect(locks()).toEqual([true, true, true]);
    answer({ success: true });
    await vi.waitFor(() => expect(locks()).toEqual([false, false, false]));
  });
});
