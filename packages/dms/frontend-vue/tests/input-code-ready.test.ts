// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as Vue from "vue";
import { startCompletion } from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import {
  formBusInjectionKey,
  formFieldInjectionKey,
} from "@nuxt/ui/composables/useFormField";
import { FORM_CONTROL_ERRORS_KEY } from "../layers/dms-ui/app/entries/composables/form/formControlErrors";
import { defined } from "./helpers/defined";
import FormField from "@nuxt/ui/components/FormField.vue";
import FieldRow from "../layers/dms-ui/app/components/field-row/FieldRow.vue";
import InputCode from "../layers/dms-ui/app/components/form/components/InputCode.vue";

const authFetch = vi.fn();
let app: Vue.App | undefined;

beforeEach(() => {
  for (const [name, value] of Object.entries(Vue)) vi.stubGlobal(name, value);
  vi.stubGlobal("useI18n", () => ({ t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDefinedFunctions", () => ({
    getFunction: () => undefined,
  }));
  authFetch.mockReset();
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

type FormBus =
  typeof formBusInjectionKey extends Vue.InjectionKey<infer Bus> ? Bus : never;

async function mountInForm(language: string, initial: string | null) {
  const model = Vue.ref(initial);
  const emitted = vi.fn<(value: string | null | undefined) => void>();
  const formEvent = vi.fn<FormBus["emit"]>();
  const syntaxError = Vue.ref<string>();
  const root = document.createElement("div");
  app = Vue.createApp({
    render: () =>
      Vue.h(InputCode, {
        language,
        modelValue: model.value,
        "onUpdate:modelValue": emitted,
      }),
  });
  app.component("UKbd", Vue.defineComponent({ render: () => Vue.h("kbd") }));
  app.provide(
    formFieldInjectionKey,
    Vue.computed(() => ({ name: "query", ariaId: "query" })),
  );
  app.provide(formBusInjectionKey, {
    on: () => () => {},
    once: () => () => {},
    off: () => {},
    reset: () => {},
    emit: formEvent,
  } satisfies FormBus);
  app.provide(FORM_CONTROL_ERRORS_KEY, {
    report: (_fieldId: string, message: string | undefined) => {
      syntaxError.value = message;
    },
  });
  app.mount(root);
  await vi.waitFor(() => expect(root.querySelector("pre")).toBeNull());
  const editor = defined(
    EditorView.findFromDOM(
      defined(root.querySelector<HTMLElement>(".cm-editor")),
    ),
  );
  return { model, emitted, formEvent, syntaxError, editor };
}

it.each([
  {
    row: "a form's row",
    field: () =>
      Vue.h(FieldRow, { label: "Query", labelFor: "query" }, () =>
        Vue.h(FormField, { name: "query" }, () =>
          Vue.h(InputCode, { id: "query", language: "sql" }),
        ),
      ),
  },
  {
    row: "a labelled UFormField",
    field: () =>
      Vue.h(FormField, { name: "query", label: "Query" }, () =>
        Vue.h(InputCode, { id: "query", language: "sql" }),
      ),
  },
])("names the editor by the label of $row", async ({ field }) => {
  const root = document.createElement("div");
  app = Vue.createApp({ render: field });
  app.component("UKbd", Vue.defineComponent({ render: () => Vue.h("kbd") }));
  app.mount(root);
  await vi.waitFor(() => expect(root.querySelector("pre")).toBeNull());
  const editor = defined(root.querySelector('[role="textbox"]'));
  const labelId = defined(editor.getAttribute("aria-labelledby"));
  expect(root.querySelector(`[id="${labelId}"]`)?.textContent?.trim()).toBe(
    "Query",
  );
});

it.each([
  { set: null, shown: "" },
  { set: "select 1\r\nfrom t", shown: "select 1\nfrom t" },
])(
  "shows $set set by the form without reporting it as typed",
  async ({ set, shown }) => {
    const { model, emitted, formEvent, editor } = await mountInForm(
      "sql",
      "select 2",
    );
    model.value = set;
    await Vue.nextTick();
    expect(editor.state.doc.toString()).toBe(shown);
    expect(emitted).not.toHaveBeenCalled();
    expect(formEvent).not.toHaveBeenCalled();
  },
);

it("checks the syntax of a value the form sets, and still reports what is typed after it", async () => {
  const { model, emitted, formEvent, syntaxError, editor } = await mountInForm(
    "json",
    null,
  );
  model.value = '{"a":';
  await Vue.nextTick();
  expect(syntaxError.value).toBe("$dms.field_errors.invalid_json");
  editor.dispatch({ changes: { from: 5, insert: "1}" } });
  expect(emitted).toHaveBeenLastCalledWith('{"a":1}');
  expect(formEvent).toHaveBeenCalled();
  expect(syntaxError.value).toBeUndefined();
});

it("replaces the static code with the initialized editor", async () => {
  const root = document.createElement("div");
  app = Vue.createApp({
    render: () =>
      Vue.h(InputCode, {
        language: "json",
        modelValue: '{"name":"Ada"}',
        fill: true,
      }),
  });
  app.component("UKbd", Vue.defineComponent({ render: () => Vue.h("kbd") }));
  app.mount(root);
  expect(root.querySelector("pre")?.textContent).toContain('"Ada"');
  await vi.waitFor(() => {
    expect(root.querySelector(".cm-editor")?.textContent).toContain('"Ada"');
    expect(root.querySelector("pre")).toBeNull();
  });
});

it("asks for the completions once, and again after a request that failed (fails when a failed answer is kept, so the field never completes until the page reloads)", async () => {
  Range.prototype.getClientRects = () => document.body.getClientRects();
  authFetch.mockRejectedValueOnce(new Error("offline"));
  authFetch.mockResolvedValue([{ label: "customer" }]);
  const root = document.createElement("div");
  document.body.append(root);
  app = Vue.createApp({
    render: () =>
      Vue.h(InputCode, { language: "text", completionsUrl: "/api/fields" }),
  });
  app.component("UKbd", Vue.defineComponent({ render: () => Vue.h("kbd") }));
  app.mount(root);
  await vi.waitFor(() => expect(root.querySelector("pre")).toBeNull());
  const editor = defined(
    EditorView.findFromDOM(
      defined(root.querySelector<HTMLElement>(".cm-editor")),
    ),
  );
  const openPopup = async () => {
    startCompletion(editor);
    await new Promise((resolve) => setTimeout(resolve, 200));
  };

  await openPopup();
  expect(authFetch).toHaveBeenCalledTimes(1);
  await openPopup();
  expect(document.body.textContent).toContain("customer");
  editor.dispatch({ changes: { from: 0, insert: " " } });
  await openPopup();

  expect(authFetch).toHaveBeenCalledTimes(2);
  root.remove();
});

it("asks for the completions again once their URL reads another page value (fails when the first answer is kept for the editor's life)", async () => {
  Range.prototype.getClientRects = () => document.body.getClientRects();
  authFetch.mockImplementation(async (url: string) => [
    { label: url.endsWith("fr") ? "client" : "customer" },
  ]);
  const completionsUrl = Vue.ref("/api/fields/en");
  const root = document.createElement("div");
  document.body.append(root);
  app = Vue.createApp({
    render: () =>
      Vue.h(InputCode, {
        language: "text",
        completionsUrl: completionsUrl.value,
      }),
  });
  app.component("UKbd", Vue.defineComponent({ render: () => Vue.h("kbd") }));
  app.mount(root);
  await vi.waitFor(() => expect(root.querySelector("pre")).toBeNull());
  const editor = defined(
    EditorView.findFromDOM(
      defined(root.querySelector<HTMLElement>(".cm-editor")),
    ),
  );
  startCompletion(editor);
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("customer"),
  );
  completionsUrl.value = "/api/fields/fr";
  await Vue.nextTick();
  editor.dispatch({ changes: { from: 0, insert: " " } });
  startCompletion(editor);
  await vi.waitFor(() => expect(document.body.textContent).toContain("client"));
  expect(authFetch).toHaveBeenCalledTimes(2);
  root.remove();
});
