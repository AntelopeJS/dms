// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  type App,
  computed,
  createApp,
  defineComponent,
  h,
  type InjectionKey,
  nextTick,
  ref,
  Suspense,
} from "vue";
import Button from "@nuxt/ui/components/Button.vue";
import Input from "@nuxt/ui/components/Input.vue";
import Popover from "@nuxt/ui/components/Popover.vue";
import InputCascader from "../layers/dms-ui/app/components/form/components/InputCascader.vue";
import RowButton from "../layers/dms-ui/app/components/row-button/RowButton.vue";
import {
  formBusInjectionKey,
  formFieldInjectionKey,
} from "@nuxt/ui/composables/useFormField";
import { host } from "./helpers/form-runtime";
import { browserRuntime, engine } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

const TREE = [
  { value: "fruit", label: "Fruit", parent: null },
  { value: "apple", label: "Apple", parent: "fruit" },
  { value: "pear", label: "Pear", parent: "fruit" },
  { value: "bread", label: "Bread", parent: null },
  { value: "milk", label: "Milk", parent: null },
];

const Icon = defineComponent({ render: () => h("i") });

let app: App | undefined;
const authFetch = vi.fn();
const presentError = vi.fn();

type FormBus =
  typeof formBusInjectionKey extends InjectionKey<infer Bus> ? Bus : never;

const formEvents: Array<Parameters<FormBus["emit"]>[0]> = [];

beforeEach(async () => {
  formEvents.length = 0;
  await engine.setupFrontendModules([]);
  authFetch.mockImplementation(async () => ({
    results: TREE,
    total: TREE.length,
  }));
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

const trigger = () => defined(host.querySelector<HTMLElement>("#category"));

async function mountCascader(
  initial?: string,
  props: { multiple?: boolean } = {},
) {
  const value = ref<string | string[] | undefined>(initial);
  app = createApp({
    render: () =>
      h(Suspense, null, {
        default: () =>
          h(InputCascader, {
            id: "category",
            ...props,
            searchUrl: "/api/categories",
            modelValue: value.value,
            "onUpdate:modelValue": (next: string | string[] | undefined) => {
              value.value = next;
            },
          }),
      }),
  });
  app.component("UPopover", Popover);
  app.component("UButton", Button);
  app.component("UInput", Input);
  app.component("UIcon", Icon);
  app.component("USkeleton", Icon);
  app.component("DmsRowButton", RowButton);
  app.provide(
    formFieldInjectionKey,
    computed(() => ({ name: "category", ariaId: "category" })),
  );
  app.provide(formBusInjectionKey, {
    on: () => () => {},
    once: () => () => {},
    off: () => {},
    reset: () => {},
    emit: (event) => formEvents.push(event),
  } satisfies FormBus);
  browserRuntime(app);
  app.mount(host);
  await vi.waitFor(() => expect(trigger()).not.toBeNull());
  return value;
}

async function openRows() {
  trigger().click();
  await vi.waitFor(() => expect(row("Milk")).toBeDefined());
}

const row = (label: string) =>
  defined(
    [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (option) => option.textContent?.trim() === label,
    ),
  );

const search = () =>
  defined(document.body.querySelector<HTMLInputElement>("input"));

/** Presses a key as a browser does: Enter clicks a focused button unless prevented. */
async function press(target: HTMLElement, key: string) {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  if (
    key === "Enter" &&
    target instanceof HTMLButtonElement &&
    !event.defaultPrevented
  )
    target.click();
  await nextTick();
  return event;
}

it("picks the focused row on Enter", async () => {
  const value = await mountCascader();
  await openRows();
  row("Milk").focus();
  await press(row("Milk"), "Enter");
  expect(value.value).toBe("milk");
});

it("picks the row the arrows moved to from the focused one", async () => {
  const value = await mountCascader();
  await openRows();
  row("Fruit").focus();
  await press(row("Fruit"), "ArrowRight");
  await press(row("Fruit"), "ArrowDown");
  await press(row("Fruit"), "Enter");
  expect(value.value).toBe("pear");
});

it("leaves Left and Right to the caret while a search is typed", async () => {
  await mountCascader();
  await openRows();
  search().value = "app";
  search().dispatchEvent(new Event("input"));
  await nextTick();
  expect((await press(search(), "ArrowLeft")).defaultPrevented).toBe(false);
  expect((await press(search(), "ArrowRight")).defaultPrevented).toBe(false);
});

it("opens and closes a branch with Right and Left without a search", async () => {
  await mountCascader();
  await openRows();
  expect((await press(search(), "ArrowRight")).defaultPrevented).toBe(true);
  expect(row("Apple").dataset.cascaderHighlighted).toBe("true");
  await press(search(), "ArrowLeft");
  expect(row("Fruit").dataset.cascaderHighlighted).toBe("true");
});

it("says why its rows are missing when the server refuses them", async () => {
  const refusal = Object.assign(new Error("Forbidden"), { status: 403 });
  authFetch.mockRejectedValue(refusal);
  await mountCascader();
  trigger().click();
  await vi.waitFor(() => expect(authFetch).toHaveBeenCalled());
  await vi.waitFor(() =>
    expect(presentError).toHaveBeenCalledExactlyOnceWith(refusal, {
      fallbackKey: "dms.form.error_title",
    }),
  );
});

it("reads as its label and its pick, with no name of its own over them", async () => {
  await mountCascader("milk");
  await vi.waitFor(() => expect(trigger().textContent).toContain("Milk"));
  expect(trigger().hasAttribute("aria-label")).toBe(false);
});

it("tells the form the field was left when Escape closes it, as a click outside does (fails when a required cascader closed that way shows no error)", async () => {
  await mountCascader();
  await openRows();
  await press(search(), "Escape");
  expect(formEvents).toEqual([{ type: "blur", name: "category" }]);
});

it("keeps the keyboard on the clicked search result while the menu stays open (fails when the emptied search sends it to the first row)", async () => {
  await mountCascader(undefined, { multiple: true });
  await openRows();
  search().value = "pea";
  search().dispatchEvent(new Event("input"));
  await nextTick();
  row("Fruit / Pear").click();
  await nextTick();
  expect(row("Pear").dataset.cascaderHighlighted).toBe("true");
  expect(row("Fruit").dataset.cascaderHighlighted).toBeUndefined();
});
