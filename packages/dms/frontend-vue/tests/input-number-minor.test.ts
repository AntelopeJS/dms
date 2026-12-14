// @vitest-environment jsdom
/**
 * A price field holding minor units (`unit: "minor"`) shows and reads the
 * amount in the main unit of its currency while its value stays a whole
 * number of minor units: 1234 shows 12.34, 12.35 typed is 1235. An amount
 * typed with more decimals than the currency allows is kept as typed (the
 * input would round it to its format's digits when it commits it), which
 * leaves a fraction of a minor unit that the field refuses under itself and
 * the form refuses on submit. Without a unit, or with `"major"`, the field
 * holds the number as typed.
 *
 * @packageDocumentation
 */
import { formFieldInjectionKey } from "@nuxt/ui/composables/useFormField";
import { NumberFieldInput, NumberFieldRoot } from "reka-ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type App,
  type SetupContext,
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
} from "vue";
import { FORM_CONTROL_ERRORS_KEY } from "../layers/dms-ui/app/entries/composables/form/formControlErrors";
import type InputNumberField from "../layers/dms-ui/app/components/form/components/InputNumber.vue";
import type { InputNumberAdjustment } from "../layers/dms-ui/app/types/input-number";
import {
  TOO_MANY_DECIMALS_MESSAGE,
  moneyAmountError,
} from "../layers/dms-ui/app/build/composables/form/moneyAmount";
import { drawableFetchedDialog } from "../layers/dms-ui/app/build/composables/confirm/fetchedConfirmDialog";
import { validateFormState } from "../layers/dms-ui/app/build/composables/form/formValidation";
import { engine } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";
import { z } from "zod";

let app: App | undefined;
let host: HTMLDivElement;
let inputAttrs: SetupContext["attrs"] = {};
const reported = new Map<string, string | undefined>();

/** `UInputNumber` drawn by reka's own number field, which does the rounding. */
const RealNumberField = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { attrs }) =>
    () => {
      inputAttrs = { ...attrs };
      return h(NumberFieldRoot, attrs, () => h(NumberFieldInput));
    },
});

async function mount(
  props: Partial<InstanceType<typeof InputNumberField>["$props"]>,
) {
  const { default: InputNumber } =
    await import("../layers/dms-ui/app/components/form/components/InputNumber.vue");
  const model = ref(props.modelValue);
  const emitted: unknown[] = [];
  app = createApp({
    render: () =>
      h(InputNumber, {
        ...props,
        modelValue: model.value,
        "onUpdate:modelValue": (next: number | null | undefined) => {
          emitted.push(next);
          model.value = next;
        },
      }),
  });
  app.component("UInputNumber", RealNumberField);
  app.provide(
    formFieldInjectionKey,
    computed(() => ({ name: "price", ariaId: "price" })),
  );
  app.provide(FORM_CONTROL_ERRORS_KEY, {
    report: (fieldId: string, message: string | undefined) =>
      reported.set(fieldId, message),
  });
  app.mount(host);
  await nextTick();
  await untilListenersAttached();
  return {
    model,
    emitted,
    input: defined(host.querySelector("input")),
  };
}

/** Vue ignores an event stamped in the millisecond its listener was attached. */
async function untilListenersAttached() {
  const attached = Date.now();
  while (Date.now() <= attached) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

async function typeAndEnter(input: HTMLInputElement, text: string) {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await new Promise((done) => setTimeout(done, 0));
}

async function typeAndLeave(input: HTMLInputElement, text: string) {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("blur"));
  await nextTick();
  await nextTick();
}

beforeEach(() => {
  engine.useDmsRuntimeConfig().public = {
    dms: { baseURL: "https://api.test", currency: undefined },
  };
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
  host = document.createElement("div");
  document.body.append(host);
  reported.clear();
  inputAttrs = {};
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("a minor price field", () => {
  it("shows the amount in the main unit of its currency", async () => {
    const { input } = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "EUR",
    });
    expect(input.value).toBe("12.34");
  });

  it("writes the decimals of the currency, none for yen, three for dinars", async () => {
    const yen = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "JPY",
    });
    expect(yen.input.value).toBe("1,234");
    app?.unmount();
    host.replaceChildren();
    const dinars = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "KWD",
    });
    expect(dinars.input.value).toBe("1.234");
  });

  it("takes the project's currency when it names none", async () => {
    engine.useDmsRuntimeConfig().public = {
      dms: { baseURL: "https://api.test", currency: "JPY" },
    };
    const { input } = await mount({ modelValue: 1234, unit: "minor" });
    expect(input.value).toBe("1,234");
  });

  it("emits the amount typed as whole minor units", async () => {
    const { emitted, input } = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "EUR",
    });
    await typeAndLeave(input, "12.35");
    expect(emitted).toEqual([1235]);
  });

  it("emits 7 cents as 7, where 0.07 * 100 drifts", async () => {
    const { emitted, input } = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "EUR",
    });
    await typeAndLeave(input, "0.07");
    expect(emitted).toEqual([7]);
  });

  it("does not round an amount typed with too many decimals, and refuses it", async () => {
    const { emitted, input, model } = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "EUR",
    });
    await typeAndLeave(input, "12.345");
    expect(emitted).toEqual([1234.5]);
    expect(model.value).toBe(1234.5);
    expect(reported.get("price")).toBe(TOO_MANY_DECIMALS_MESSAGE);
    expect(input.value).toBe("12.345");
  });

  it("lets go of the refusal once the amount is whole again", async () => {
    const { input } = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "EUR",
    });
    await typeAndLeave(input, "12.345");
    await typeAndLeave(input, "12.34");
    expect(reported.get("price")).toBeUndefined();
  });

  it("refuses a decimal typed in a currency that has none", async () => {
    const { emitted, input } = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "JPY",
    });
    await typeAndLeave(input, "12.5");
    expect(emitted).toEqual([12.5]);
    expect(reported.get("price")).toBe(TOO_MANY_DECIMALS_MESSAGE);
  });

  it("refuses a fraction a form already holds", async () => {
    await mount({ modelValue: 1234.5, unit: "minor", currency: "EUR" });
    expect(reported.get("price")).toBe(TOO_MANY_DECIMALS_MESSAGE);
  });

  it("hands min, max and step to the input in the main unit", async () => {
    await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "EUR",
      min: 0,
      max: 500000,
      step: 1,
    });
    expect(inputAttrs.min).toBe(0);
    expect(inputAttrs.max).toBe(5000);
    expect(inputAttrs.step).toBe(0.01);
  });

  it("steps by one minor unit when it names no step", async () => {
    await mount({ modelValue: 1234, unit: "minor", currency: "EUR" });
    expect(inputAttrs.step).toBe(0.01);
  });

  it("keeps the unit and the currency off the input element", async () => {
    await mount({ modelValue: 1234, unit: "minor", currency: "EUR" });
    expect(inputAttrs.unit).toBeUndefined();
    expect(inputAttrs.currency).toBeUndefined();
    expect(host.querySelector("input")?.getAttribute("currency")).toBeNull();
    expect(host.querySelector("input")?.getAttribute("unit")).toBeNull();
  });
});

describe("a minor price field kept within its bounds", () => {
  it("reports an adjusted amount in minor units", async () => {
    const adjustments: InputNumberAdjustment[] = [];
    const { input, model } = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "EUR",
      min: 0,
      max: 5000,
      onAdjust: (adjustment: InputNumberAdjustment) =>
        adjustments.push(adjustment),
    });
    await typeAndEnter(input, "99.99");
    expect(model.value).toBe(5000);
    expect(adjustments).toEqual([{ typed: 9999, value: 5000, reason: "max" }]);
  });

  it("reports no adjustment for an amount kept as typed", async () => {
    const adjustments: InputNumberAdjustment[] = [];
    const { input } = await mount({
      modelValue: 1234,
      unit: "minor",
      currency: "EUR",
      onAdjust: (adjustment: InputNumberAdjustment) =>
        adjustments.push(adjustment),
    });
    await typeAndEnter(input, "12.345");
    expect(adjustments).toEqual([]);
  });
});

describe("a major price field, and a number field with no unit", () => {
  it("hold the number as typed", async () => {
    const major = await mount({
      modelValue: 12.34,
      unit: "major",
      currency: "EUR",
      step: 0.01,
    });
    expect(major.input.value).toBe("12.34");
    await typeAndLeave(major.input, "12.35");
    expect(major.emitted).toEqual([12.35]);
    expect(reported.get("price")).toBeUndefined();
    app?.unmount();
    host.replaceChildren();

    const plain = await mount({ modelValue: 1234 });
    expect(plain.input.value).toBe("1,234");
    await typeAndLeave(plain.input, "1500");
    expect(plain.emitted).toEqual([1500]);
  });

  it("do not refuse a fraction", async () => {
    await mount({ modelValue: 12.345, unit: "major", currency: "EUR" });
    expect(reported.get("price")).toBeUndefined();
  });
});

describe("moneyAmountError", () => {
  it("names a fraction of a minor unit and nothing else", () => {
    expect(moneyAmountError(1234.5)).toBe(TOO_MANY_DECIMALS_MESSAGE);
    expect(moneyAmountError(1234)).toBeUndefined();
    expect(moneyAmountError(0)).toBeUndefined();
    expect(moneyAmountError(null)).toBeUndefined();
    expect(moneyAmountError(undefined)).toBeUndefined();
    expect(moneyAmountError(Number.NaN)).toBeUndefined();
  });
});

describe("a form holding a minor price with too many decimals", () => {
  const schema = z.object({ price: z.number().int() });
  const field = { id: "price", type: "price", required: false };

  it("is refused with the too-many-decimals message the field reported", async () => {
    const result = await validateFormState(
      schema,
      { price: 1234.5 },
      {
        fields: [field],
        requiredMessage: "required",
        controlErrors: new Map([["price", "too many decimals"]]),
      },
    );
    expect(result).toEqual({
      issues: [{ message: "too many decimals", path: ["price"] }],
    });
  });

  it("goes through with a whole amount", async () => {
    const result = await validateFormState(
      schema,
      { price: 1235 },
      { fields: [field], requiredMessage: "required" },
    );
    expect(result).toEqual({ value: { price: 1235 } });
  });
});

describe("a price field of a fetched confirm dialog", () => {
  it("keeps its unit and its currency, which the field needs to read the amount", () => {
    const dialog = drawableFetchedDialog({
      title: "Refund",
      fields: [
        {
          id: "amount",
          type: "price",
          component: {
            componentName: "dms-input-number",
            options: { unit: "minor", currency: "EUR", step: 1, onclick: "x" },
          },
        },
      ],
    });
    expect(dialog?.fields?.[0]?.component.options).toEqual({
      unit: "minor",
      currency: "EUR",
      step: 1,
    });
  });
});
