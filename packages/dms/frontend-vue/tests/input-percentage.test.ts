// @vitest-environment jsdom
import { NumberFieldInput, NumberFieldRoot } from "reka-ui";
import { afterEach, beforeEach, expect, it } from "vitest";
import { type App, createApp, defineComponent, h, nextTick, ref } from "vue";
import InputPercentage from "../layers/dms-ui/app/components/form/components/InputPercentage.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;
let host: HTMLDivElement;

const RealNumberField = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { attrs }) =>
    () =>
      h(NumberFieldRoot, attrs, () => h(NumberFieldInput)),
});

/** Types `text`, or nothing, then leaves the field: what the form holds. */
async function leaveWith(stored: number | null, text?: string) {
  const model = ref<number | null | undefined>(stored);
  app = createApp({
    render: () =>
      h(InputPercentage, {
        modelValue: model.value,
        "onUpdate:modelValue": (next: number | null | undefined) => {
          model.value = next;
        },
      }),
  });
  app.component("UInputNumber", RealNumberField);
  app.mount(host);
  await nextTick();
  const input = defined(host.querySelector("input"));
  if (text !== undefined) {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  input.dispatchEvent(new Event("blur"));
  await nextTick();
  return model.value;
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
});

it("stores 1.1 % as 0.011, where 1.1 / 100 drifts", async () => {
  expect(await leaveWith(null, "1.1")).toBe(0.011);
});

it.each([0.011, 0.1234567])(
  "keeps a stored %s when the field is left untouched",
  async (stored) => {
    expect(await leaveWith(stored)).toBe(stored);
  },
);
