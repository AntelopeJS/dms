// @vitest-environment jsdom
/**
 * A row added to an array field is empty: it is checked once its cells are
 * filled or the form is submitted, never flagged "required" the moment it
 * appears. Changing, moving or removing a row validates the field as before.
 *
 * A read-only array field shows its rows and nothing to change them with.
 *
 * @packageDocumentation
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  inject,
  computed,
  watch,
  onBeforeUnmount,
  type App,
} from "vue";
import {
  formBusInjectionKey,
  formFieldInjectionKey,
} from "@nuxt/ui/composables/useFormField";
import type { FormEvent } from "@nuxt/ui";
import { useEventBus } from "@vueuse/core";
import Repeater from "../layers/dms-ui/app/components/form/components/InputRepeater.vue";
import { registerDmsComponent } from "#dms/frontend-module";
import { defined } from "./helpers/defined";

registerDmsComponent(
  "dms-input-text",
  defineComponent({
    props: { modelValue: String },
    setup: (props) => () => h("input", { value: props.modelValue }),
  }),
);

let app: App | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const Button = defineComponent({
  props: { label: { type: String, default: "" } },
  emits: ["click"],
  setup:
    (props, { emit }) =>
    () =>
      h("button", { onClick: () => emit("click") }, props.label),
});

type Rows = InstanceType<typeof Repeater>["$props"]["modelValue"];

async function mount(
  rows: Rows,
  options: { sortable?: boolean; disabled?: boolean } = {},
) {
  for (const [name, value] of Object.entries({
    inject,
    computed,
    ref,
    watch,
    onBeforeUnmount,
  })) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));

  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
  const events: string[] = [];
  const model = ref<Rows>(rows);
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () =>
      h(Repeater, {
        columns: [
          {
            id: "name",
            required: true,
            component: { componentName: "dms-input-text" },
          },
        ],
        modelValue: model.value,
        ...options,
        "onUpdate:modelValue": (next: Rows) => (model.value = next),
      }),
  });
  const bus = useEventBus<FormEvent<object>, string>(Symbol("form-bus"));
  bus.on((event) => events.push(event.type));
  app.provide(formBusInjectionKey, bus);
  app.provide(
    formFieldInjectionKey,
    computed(() => ({ name: "contacts", ariaId: "contacts-field" })),
  );
  app.component("UButton", Button);
  app.component("UIcon", Button);
  app.mount(host);
  await nextTick();
  return { host, events, model };
}

describe("an array field's rows", () => {
  it("adds an empty row without validating the field", async () => {
    const { host, events, model } = await mount([]);
    defined(
      host.querySelector<HTMLButtonElement>("button:last-of-type"),
    ).click();
    await nextTick();
    expect(model.value).toEqual([{}]);
    expect(events).toEqual([]);
  });

  it("validates once a row is removed", async () => {
    const { host, events } = await mount([{ name: "a" }, { name: "b" }]);
    defined(host.querySelector<HTMLButtonElement>("button")).click();
    await nextTick();
    expect(events).toEqual(["change"]);
  });

  it("keeps the focus on the handle of a row moved up with the arrow keys", async () => {
    const { host, model } = await mount(
      [{ name: "a" }, { name: "b" }, { name: "c" }],
      { sortable: true },
    );
    const handle = defined(
      host.querySelectorAll<HTMLButtonElement>("button[draggable]")[2],
    );
    handle.focus();
    for (const expected of [
      ["a", "c", "b"],
      ["c", "a", "b"],
    ]) {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }),
      );
      await nextTick();
      await nextTick();
      expect(model.value?.map((row) => row.name)).toEqual(expected);
      expect(document.activeElement).toBe(handle);
    }
  });

  it("shows only the rows' values when disabled", async () => {
    const { host } = await mount([{ name: "a" }, { name: "b" }], {
      sortable: true,
      disabled: true,
    });
    expect(host.querySelectorAll("input")).toHaveLength(0);
    expect(host.querySelectorAll("button")).toHaveLength(0);
    const cells = [...host.querySelectorAll("tbody td")];
    expect(cells.map((cell) => cell.textContent?.trim())).toEqual(["a", "b"]);
  });
});
