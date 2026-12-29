// @vitest-environment jsdom
/**
 * A form field draws the slots its type declares, inside the Nuxt UI control
 * it wraps. The controls are the real ones, so a slot the field does not hand
 * over, or hands over to a part the control does not draw, is missing here.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type App,
  type Component,
  type Slot,
  computed,
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  onUnmounted,
  ref,
  watch,
} from "vue";
import Button from "@nuxt/ui/components/Button.vue";
import Calendar from "@nuxt/ui/components/Calendar.vue";
import Checkbox from "@nuxt/ui/components/Checkbox.vue";
import Input from "@nuxt/ui/components/Input.vue";
import NuxtInputNumber from "@nuxt/ui/components/InputNumber.vue";
import { defined } from "./helpers/defined";

type Field = () => Promise<{ default: Component }>;

const FIELDS = {
  InputCheckbox: () =>
    import("../layers/dms-ui/app/components/form/components/InputCheckbox.vue"),
  InputEmail: () =>
    import("../layers/dms-ui/app/components/form/components/InputEmail.vue"),
  InputNumber: () =>
    import("../layers/dms-ui/app/components/form/components/InputNumber.vue"),
  InputPassword: () =>
    import("../layers/dms-ui/app/components/form/components/InputPassword.vue"),
  InputPercentage: () =>
    import("../layers/dms-ui/app/components/form/components/InputPercentage.vue"),
  DatePicker: () =>
    import("../layers/dms-ui/app/components/form/components/DatePicker.vue"),
} satisfies Record<string, Field>;

const OpenPopover = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", [slots.default?.(), slots.content?.()]),
});

let app: App | undefined;
let host: HTMLDivElement;

async function mount(
  field: Field,
  props: Parameters<typeof h>[1],
  slots: Record<string, Slot> = {},
): Promise<void> {
  const { default: component } = await field();
  app = createApp({ render: () => h(component, props, slots) });
  app.config.globalProperties.$t = (key: string) => key;
  app.component("UPopover", OpenPopover);
  app.component("UButton", Button);
  app.component("UCalendar", Calendar);
  app.component("UCheckbox", Checkbox);
  app.component("UInput", Input);
  app.component("UInputNumber", NuxtInputNumber);
  app.mount(host);
  await nextTick();
}

/** A slot that draws `text` on a button, which the steppers bind their press to. */
const drawing =
  (text: string): Slot =>
  () => [h("button", { type: "button", "data-slotted": text }, text)];

const slotted = (text: string) =>
  host.querySelectorAll<HTMLElement>(`[data-slotted="${text}"]`);
function press(button: HTMLElement): void {
  for (const type of ["pointerdown", "pointerup"]) {
    const event = new MouseEvent(type, { bubbles: true });
    button.dispatchEvent(
      Object.assign(event, { pointerId: 1, pointerType: "mouse" }),
    );
  }
}
const part = (name: string) =>
  host.querySelectorAll<HTMLElement>(`[data-slot="${name}"]`);

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("inject", inject);
  vi.stubGlobal("onUnmounted", onUnmounted);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref(null) }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (key: string) => key,
  }));
  vi.stubGlobal("useI18n", () => ({
    locale: ref("en"),
    t: (key: string) => key,
  }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("the slots of a form field", () => {
  it("InputCheckbox hands `label` and `description` their text", async () => {
    await mount(
      FIELDS.InputCheckbox,
      { label: "Terms", description: "Read them first" },
      {
        label: ({ label }) => [h("b", `[${label}]`)],
        description: ({ description }) => [h("i", `[${description}]`)],
      },
    );
    expect(defined(part("label")[0]).textContent).toBe("[Terms]");
    expect(defined(part("description")[0]).textContent).toBe(
      "[Read them first]",
    );
  });

  it("InputEmail draws `leading` in place of the envelope, `trailing` and `default`", async () => {
    await mount(
      FIELDS.InputEmail,
      {},
      {
        leading: drawing("at"),
        trailing: drawing("verified"),
        default: drawing("extra"),
      },
    );
    expect(defined(part("leading")[0]).contains(slotted("at")[0] ?? null)).toBe(
      true,
    );
    expect(part("leadingIcon")).toHaveLength(0);
    expect(
      defined(part("trailing")[0]).contains(slotted("verified")[0] ?? null),
    ).toBe(true);
    expect(slotted("extra")).toHaveLength(1);
  });

  it("InputNumber draws `increment` and `decrement` on its steppers, which still step", async () => {
    const onUpdate = vi.fn();
    await mount(
      FIELDS.InputNumber,
      { modelValue: 5, "onUpdate:modelValue": onUpdate },
      { increment: drawing("more"), decrement: drawing("less") },
    );
    expect(host.querySelectorAll("button")).toHaveLength(2);
    press(defined(slotted("more")[0]));
    expect(onUpdate).toHaveBeenLastCalledWith(6);
    expect(slotted("less")).toHaveLength(1);
  });
});

describe("the slots of InputPassword", () => {
  it("keeps the eye beside `trailing`, on the password and its confirmation", async () => {
    await mount(
      FIELDS.InputPassword,
      { id: "secret", confirmPassword: true },
      {
        leading: drawing("key"),
        trailing: drawing("strength"),
        default: drawing("extra"),
      },
    );
    expect(part("trailing")).toHaveLength(2);
    for (const end of part("trailing")) {
      expect(end.querySelectorAll("[data-slotted=strength]")).toHaveLength(1);
      expect(end.querySelectorAll("[aria-pressed]")).toHaveLength(1);
    }
    expect(slotted("key")).toHaveLength(2);
    expect(slotted("extra")).toHaveLength(2);
  });
});

describe("the slots of InputPercentage", () => {
  it("shows the stepper a slot draws, and only that one", async () => {
    const onUpdate = vi.fn();
    await mount(
      FIELDS.InputPercentage,
      { modelValue: 0.5, step: 1, "onUpdate:modelValue": onUpdate },
      { increment: drawing("more") },
    );
    expect(host.querySelectorAll("button")).toHaveLength(1);
    press(defined(slotted("more")[0]));
    expect(onUpdate).toHaveBeenLastCalledWith(0.51);
  });

  it("has no stepper without a slot, nor with `increment` set to false", async () => {
    await mount(FIELDS.InputPercentage, { modelValue: 0.5 });
    expect(host.querySelectorAll("button")).toHaveLength(0);
    app?.unmount();
    await mount(
      FIELDS.InputPercentage,
      { modelValue: 0.5, increment: false },
      { increment: drawing("more") },
    );
    expect(host.querySelectorAll("button")).toHaveLength(0);
  });
});

describe("the slots of DatePicker", () => {
  it("draws `heading`, `week-day` and `day` in its calendar", async () => {
    await mount(
      FIELDS.DatePicker,
      { modelValue: "2026-03-05" },
      {
        heading: ({ value }) => [h("b", { "data-heading": "" }, `[${value}]`)],
        "week-day": ({ day }) => [h("i", { "data-week-day": "" }, `[${day}]`)],
        day: ({ day }) => [h("u", { "data-day": String(day) }, `${day.day}!`)],
      },
    );
    expect(host.querySelector("[data-heading]")?.textContent).toBe(
      "[March 2026]",
    );
    expect(host.querySelectorAll("[data-week-day]")).toHaveLength(7);
    expect(host.querySelector('[data-day="2026-03-05"]')?.textContent).toBe(
      "5!",
    );
  });
});
