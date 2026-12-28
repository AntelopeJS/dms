// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isObject, isString } from "../layers/dms-core/app/utils/type-check";
import {
  type App,
  type Component,
  type InjectionKey,
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  provide,
  ref,
  watch,
} from "vue";
import {
  formBusInjectionKey,
  formFieldInjectionKey,
  useFormField,
} from "@nuxt/ui/composables/useFormField";
import Input from "@nuxt/ui/components/Input.vue";
import { defined } from "./helpers/defined";

const fieldError = ref<string | undefined>();
type FormBus =
  typeof formBusInjectionKey extends InjectionKey<infer Bus> ? Bus : never;

const formEvents: Array<NonNullable<Parameters<FormBus["emit"]>[0]>> = [];

let app: App | undefined;
let host: HTMLDivElement;

async function flush(): Promise<void> {
  for (let tick = 0; tick < 4; tick++) await nextTick();
}

const passThrough = (tag: string) =>
  defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () =>
        h(
          tag,
          Object.fromEntries(
            Object.entries(attrs).map(([key, value]) => [
              key,
              isObject(value) && !Array.isArray(value)
                ? JSON.stringify(value)
                : value,
            ]),
          ),
          [slots.default?.(), slots.content?.()],
        );
    },
  });

async function mountInField(
  control: Component,
  props: Record<string, string> = {},
  input: Component = passThrough("input"),
): Promise<void> {
  const Field = defineComponent({
    setup() {
      provide(
        formFieldInjectionKey,
        computed(() => ({
          name: "field",
          error: fieldError.value,
          ariaId: "field-aria",
        })),
      );
      provide(formBusInjectionKey, {
        on: () => () => {},
        once: () => () => {},
        off: () => {},
        reset: () => {},
        emit: (event) => {
          if (event) formEvents.push(event);
        },
      } satisfies FormBus);
      return () => h(control, { id: "field", ...props });
    },
  });
  app = createApp(Field);
  app.component("UPopover", passThrough("div"));
  app.component("UButton", passThrough("button"));
  app.component("UCalendar", passThrough("div"));
  app.component(
    "UColorPicker",
    defineComponent({ render: () => h("div", { "data-picker": "" }) }),
  );
  app.component("UInput", input);
  app.mount(host);
  await flush();
}

beforeEach(() => {
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref(null) }));
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useFormField", useFormField);
  vi.stubGlobal("isString", isString);
  vi.stubGlobal(
    "isObject",
    (value: Parameters<typeof isObject>[0]) =>
      isObject(value) && value !== null,
  );
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
  fieldError.value = undefined;
  formEvents.length = 0;
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

it("requests an email keyboard without autocompleting the administrator's address", async () => {
  const { default: InputEmail } =
    await import("../layers/dms-ui/app/components/form/components/InputEmail.vue");
  await mountInField(InputEmail, {}, Input);

  const input = defined(host.querySelector("input"));
  expect(input.type).toBe("email");
  expect(input.autocomplete).toBe("off");
});

it("keeps the autocomplete an email field is given (fails when it is always off)", async () => {
  const { default: InputEmail } =
    await import("../layers/dms-ui/app/components/form/components/InputEmail.vue");
  await mountInField(InputEmail, { autocomplete: "email" }, Input);
  expect(defined(host.querySelector("input")).autocomplete).toBe("email");
});

it("marks the date picker trigger invalid and describes it by the error", async () => {
  const { default: DatePicker } =
    await import("../layers/dms-ui/app/components/form/components/DatePicker.vue");
  await mountInField(DatePicker);
  const trigger = () => defined(host.querySelector("button"));

  expect(trigger().getAttribute("aria-invalid")).not.toBe("true");
  expect(trigger().getAttribute("class")).not.toContain("ring-error");

  fieldError.value = "This field is required.";
  await flush();

  expect(trigger().id).toBe("field");
  expect(trigger().getAttribute("aria-invalid")).toBe("true");
  expect(trigger().getAttribute("aria-describedby")).toBe("field-aria-error");
  expect(trigger().getAttribute("class")).toContain("ring-error");
});

it("keeps the date bounds on the calendar", async () => {
  const { default: DatePicker } =
    await import("../layers/dms-ui/app/components/form/components/DatePicker.vue");
  await mountInField(DatePicker, {
    minDate: "2026-01-01",
    maxDate: "2026-12-31",
  });
  const calendar = defined(host.querySelector("[min-value]"));

  expect(calendar.getAttribute("min-value")).toContain("2026");
  expect(calendar.getAttribute("max-value")).toContain("2026");
});

it("opens the real colour picker from the colour field's swatch (fails when the picker is written with a Lazy prefix the Vite resolver cannot find)", async () => {
  const { default: InputColor } =
    await import("../layers/dms-ui/app/components/form/components/InputColor.vue");
  await mountInField(InputColor);

  expect(host.querySelector("[data-picker]")).not.toBeNull();
  expect(host.querySelector("lazyucolorpicker")).toBeNull();
});

it("names the colour field's swatch, which the field's label does not", async () => {
  const { default: InputColor } =
    await import("../layers/dms-ui/app/components/form/components/InputColor.vue");
  await mountInField(InputColor);
  expect(defined(host.querySelector("button")).getAttribute("aria-label")).toBe(
    "dms.form.color.picker",
  );
});

it("marks the colour field invalid on both its swatch and its input", async () => {
  const { default: InputColor } =
    await import("../layers/dms-ui/app/components/form/components/InputColor.vue");
  await mountInField(InputColor);
  const swatch = () => defined(host.querySelector("button"));
  const input = () => defined(host.querySelector("input"));

  expect(swatch().className).toContain("border-accented");

  fieldError.value = "This field is required.";
  await flush();

  expect(swatch().className).toContain("border-error");
  expect(swatch().className).not.toContain("border-accented");
  expect(input().getAttribute("color")).toBe("error");
  expect(input().getAttribute("aria-invalid")).toBe("true");
  expect(input().id).toBe("field");
});
