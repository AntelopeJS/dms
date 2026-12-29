// @vitest-environment jsdom
/**
 * A form field draws the slots its type declares and honours the options it
 * shares with the Nuxt UI control it wraps. The controls are the real ones, so
 * a slot or an option the field does not hand over, or hands over to a part the
 * control does not draw, is missing here.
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
import Icon from "@nuxt/ui/components/Icon.vue";
import Input from "@nuxt/ui/components/Input.vue";
import NuxtInputNumber from "@nuxt/ui/components/InputNumber.vue";
import Select from "@nuxt/ui/components/Select.vue";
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
  InputSelect: () =>
    import("../layers/dms-ui/app/components/form/components/InputSelect.vue"),
  InputText: () =>
    import("../layers/dms-ui/app/components/form/components/InputText.vue"),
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
  app.component("UIcon", Icon);
  app.component("UInput", Input);
  app.component("UInputNumber", NuxtInputNumber);
  app.component("USelect", Select);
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

describe("the slots of InputText", () => {
  it("draws `leading`, `default` and `trailing`", async () => {
    await mount(
      FIELDS.InputText,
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
    expect(
      defined(part("trailing")[0]).contains(slotted("verified")[0] ?? null),
    ).toBe(true);
    expect(slotted("extra")).toHaveLength(1);
  });

  it("keeps the counter beside `trailing` (fails when one replaces the other)", async () => {
    await mount(
      FIELDS.InputText,
      { modelValue: "Acme", maxLength: 60, showCount: true },
      { trailing: drawing("verified") },
    );
    const end = defined(part("trailing")[0]);
    expect(end.querySelectorAll("[data-slotted=verified]")).toHaveLength(1);
    expect(
      end.querySelector("[data-character-count]")?.textContent?.trim(),
    ).toBe("4 / 60");
  });

  it("keeps the value clear of `trailing` and the counter, unless the caller's `ui` sets the room", async () => {
    const fieldOf = async (ui?: Record<string, string>) => {
      await mount(
        FIELDS.InputText,
        { maxLength: 60, showCount: true, ui },
        { trailing: drawing("verified") },
      );
      return defined(host.querySelector("input")).classList;
    };
    expect(await fieldOf()).toContain("pe-24");
    app?.unmount();
    const custom = await fieldOf({ base: "pe-40" });
    expect(custom).toContain("pe-40");
    expect(custom).not.toContain("pe-24");
  });
});

describe("the slots of InputSelect", () => {
  const OPEN = { open: true, portal: false };
  const items = [
    {
      label: "Paid",
      value: "paid",
      icon: "i-ph-check",
      iconColor: "success",
      textColor: "success",
    },
    { label: "Late", value: "late" },
  ];

  it("draws the slots of the trigger, `default` in place of the coloured pick", async () => {
    await mount(
      FIELDS.InputSelect,
      { items, modelValue: "paid" },
      {
        leading: drawing("before"),
        default: ({ modelValue }) => [h("b", `[${modelValue}]`)],
        trailing: drawing("after"),
      },
    );
    expect(defined(part("value")[0]).textContent).toBe("[paid]");
    expect(slotted("before")).toHaveLength(1);
    expect(slotted("after")).toHaveLength(1);
  });

  it("draws the slots of the menu, `item-leading` and `item-label` in place of its own", async () => {
    await mount(
      FIELDS.InputSelect,
      { items, ...OPEN },
      {
        "content-top": drawing("top"),
        "content-bottom": drawing("bottom"),
        "item-leading": ({ item }) => [h("i", `<${item.value}>`)],
        "item-label": ({ item }) => [h("b", `[${item.label}]`)],
        "item-description": ({ index }) => [h("u", `#${index}`)],
        "item-trailing": drawing("end"),
      },
    );
    expect([...part("item")].map((item) => item.textContent)).toEqual([
      "<paid>[Paid]#0end",
      "<late>[Late]#1end",
    ]);
    expect(slotted("top")).toHaveLength(1);
    expect(slotted("bottom")).toHaveLength(1);
  });

  it("draws `item` in place of the whole line", async () => {
    await mount(
      FIELDS.InputSelect,
      { items, ...OPEN },
      { item: ({ item }) => [h("b", `[${item.label}]`)] },
    );
    expect([...part("item")].map((item) => item.innerHTML)).toEqual([
      "<b>[Paid]</b>",
      "<b>[Late]</b>",
    ]);
  });

  it("keeps the colours of its items when the caller fills another slot", async () => {
    await mount(
      FIELDS.InputSelect,
      { items, modelValue: "paid", ...OPEN },
      { "content-top": drawing("top") },
    );
    const coloured = (within: HTMLElement) =>
      [...within.querySelectorAll<HTMLElement>("[style*=color]")].map((node) =>
        node.textContent?.trim(),
      );
    expect(coloured(defined(part("value")[0]))).toEqual(["", "Paid"]);
    expect(coloured(defined(part("item")[0]))).toEqual(["", "Paid"]);
  });
});

describe("the steppers of InputNumber", () => {
  const stepper = (name: "increment" | "decrement") =>
    part(name)[0]?.querySelector("button") ?? null;
  const NEUTRAL = "text-muted";

  it("draws both in neutral when the caller sets neither, or sets `true`", async () => {
    for (const props of [{}, { increment: true, decrement: true }]) {
      await mount(FIELDS.InputNumber, { modelValue: 5, ...props });
      expect(defined(stepper("increment")).className).toContain(NEUTRAL);
      expect(defined(stepper("decrement")).className).toContain(NEUTRAL);
      app?.unmount();
    }
  });

  it.each([
    ["increment", "decrement"],
    ["decrement", "increment"],
  ] as const)("hides `%s` alone when it is false", async (hidden, kept) => {
    await mount(FIELDS.InputNumber, { modelValue: 5, [hidden]: false });
    expect(stepper(hidden)).toBeNull();
    expect(stepper(kept)).not.toBeNull();
  });

  it.each([
    ["beside the steppers", {}, "end-8"],
    ["beside the one left", { increment: false }, "end-8"],
    [
      "at the end without them",
      { increment: false, decrement: false },
      "end-2.5",
    ],
  ])("puts the `suffix` %s", async (_place, props, end) => {
    await mount(FIELDS.InputNumber, {
      modelValue: 5,
      suffix: "days",
      ...props,
    });
    expect(
      defined(host.querySelector("[data-field-suffix]")).classList,
    ).toContain(end);
  });

  it("merges an object over the neutral colour", async () => {
    await mount(FIELDS.InputNumber, {
      modelValue: 5,
      increment: { "aria-label": "Add a day" },
      decrement: { color: "error" },
    });
    const increment = defined(stepper("increment"));
    expect(increment.getAttribute("aria-label")).toBe("Add a day");
    expect(increment.className).toContain(NEUTRAL);
    expect(defined(stepper("decrement")).className).toContain("text-error");
  });
});

describe("the `ui` of InputPassword", () => {
  it("reaches the password and its confirmation, over the field's own classes", async () => {
    await mount(FIELDS.InputPassword, {
      id: "secret",
      confirmPassword: true,
      ui: { base: "font-mono", trailing: "pe-4", root: "max-w-44" },
    });
    const inputs = host.querySelectorAll("input");
    expect(inputs).toHaveLength(2);
    for (const input of inputs) expect(input.classList).toContain("font-mono");
    for (const root of part("root"))
      expect(root.classList).toContain("max-w-44");
    for (const end of part("trailing")) {
      expect(end.classList).toContain("pe-4");
      expect(end.classList).not.toContain("pe-1");
    }
  });

  it("hands a function the field's own classes with the defaults, and keeps what it returns", async () => {
    await mount(FIELDS.InputPassword, {
      ui: { trailing: (defaults: string) => `${defaults} pe-4` },
    });
    const end = defined(part("trailing")[0]);
    expect(end.classList).toContain("absolute");
    expect(end.classList).toContain("pe-4");
    expect(end.classList).not.toContain("pe-1");
  });

  it("keeps the room `trailing` needs beside the eye when it names another part", async () => {
    await mount(
      FIELDS.InputPassword,
      { ui: { base: "font-mono" } },
      { trailing: drawing("strength") },
    );
    const input = defined(host.querySelector("input"));
    expect(input.classList).toContain("font-mono");
    expect(input.classList).toContain("pe-16");
    expect(defined(part("trailing")[0]).classList).toContain("gap-1.5");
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
