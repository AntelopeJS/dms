// @vitest-environment jsdom
import "./helpers/vue-globals";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as vue from "vue";
import { type App, createApp, defineComponent, h, nextTick, ref } from "vue";
import { formFieldInjectionKey } from "@nuxt/ui/composables/useFormField";
import { FORM_CONTROL_ERRORS_KEY } from "../layers/dms-ui/app/entries/composables/form/formControlErrors";
import { defined } from "./helpers/defined";

const { default: InputTime } =
  await import("../layers/dms-ui/app/components/form/components/InputTime.vue");
const { formatDuration, readTimeSpan } =
  await import("../layers/dms-core/app/utils/formatter");
const { setRegionalPreferencesSource } =
  await import("../layers/dms-core/app/utils/regional");

const HOUR = 3_600_000;
const MINUTE = 60_000;

const TextInput = defineComponent({
  inheritAttrs: false,
  props: { modelValue: { type: String, default: undefined } },
  emits: ["update:modelValue", "blur"],
  setup:
    (props, { emit, attrs }) =>
    () =>
      h("input", {
        onKeydown: attrs.onKeydown,
        value: props.modelValue ?? "",
        onInput: (event: Event) =>
          emit(
            "update:modelValue",
            event.target instanceof HTMLInputElement ? event.target.value : "",
          ),
        onBlur: () => emit("blur"),
      }),
});

const reported = new Map<string, string | undefined>();
let app: App | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  for (const [name, value] of Object.entries(vue)) vi.stubGlobal(name, value);
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
  reported.clear();
  vi.stubGlobal("formatDuration", formatDuration);
  vi.stubGlobal("readTimeSpan", readTimeSpan);
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
  setRegionalPreferencesSource(() => ({}));
});

async function mountTime(props: { clock?: boolean; value: number | null }) {
  const value = ref<number | null>(props.value);
  app = createApp({
    render: () =>
      h(InputTime, {
        clock: props.clock,
        modelValue: value.value,
        "onUpdate:modelValue": (next: number | null) => (value.value = next),
      }),
  });
  app.component("UInput", TextInput);
  app.provide(
    formFieldInjectionKey,
    vue.computed(() => ({ name: "length", ariaId: "length" })),
  );
  app.provide(FORM_CONTROL_ERRORS_KEY, {
    report: (field: string, message: string | undefined) =>
      reported.set(field, message),
  });
  app.mount(host);
  await nextTick();
  const input = defined(host.querySelector("input"));
  const type = async (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("blur"));
    await nextTick();
    await nextTick();
  };
  const pressEnter = (text?: string) => {
    if (text !== undefined) {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  };
  return { value, input, type, pressEnter };
}

describe("a time input without the clock", () => {
  it("shows a duration and keeps one longer than a day; fails on a duration read as a time of day", async () => {
    const { input, value, type } = await mountTime({ value: 7.5 * HOUR });
    expect(input.value).toBe("7 h 30 min");
    await type("26:00");
    expect(value.value).toBe(26 * HOUR);
    expect(input.value).toBe("26 h");
  });
});

describe("Enter in a time input, which submits its form", () => {
  it("stores the duration typed before the form reads it", async () => {
    const { value, pressEnter } = await mountTime({ value: HOUR });
    pressEnter("2h");
    expect(value.value).toBe(2 * HOUR);
  });

  it("refuses a duration it cannot read, and keeps the text to correct", async () => {
    const { input, pressEnter } = await mountTime({ value: HOUR });
    pressEnter("abc");
    expect(reported.get("length")).toBe("$dms.field_errors.invalid_duration");
    await nextTick();
    expect(input.value).toBe("abc");

    pressEnter("3h");
    expect(reported.get("length")).toBeUndefined();
  });
});

describe("a refused duration", () => {
  it.each([
    ["the duration it opened with", 1.5 * HOUR, "1 h 30 min"],
    ["another duration", 2 * HOUR, "2 h"],
  ])(
    "is no longer refused once the form sets %s",
    async (_name, next, shown) => {
      const { input, value, type } = await mountTime({ value: 1.5 * HOUR });
      await type("abc");
      expect(reported.get("length")).toBe("$dms.field_errors.invalid_duration");
      value.value = next;
      await nextTick();
      expect(input.value).toBe(shown);
      expect(reported.get("length")).toBeUndefined();
    },
  );
});

describe("a time input with the clock", () => {
  it("shows the time of day, midnight as 00:00; fails on a duration shown (0 ms, 7 h 30 min)", async () => {
    const half = await mountTime({ clock: true, value: 7.5 * HOUR });
    expect(half.input.value).toBe("07:30");
    app?.unmount();
    const midnight = await mountTime({ clock: true, value: 0 });
    expect(midnight.input.value).toBe("00:00");
  });

  it.each([
    ["09:15", 9 * HOUR + 15 * MINUTE],
    ["25:00", 24 * HOUR - MINUTE],
    ["-1:00", 0],
  ])(
    "keeps %s within the day it is on: %s milliseconds",
    async (typed, expected) => {
      const { value, type } = await mountTime({ clock: true, value: HOUR });
      await type(typed);
      expect(value.value).toBe(expected);
    },
  );

  it("keeps an untouched afternoon written with the no-break space of Spanish", async () => {
    vi.stubGlobal("useI18n", () => ({ locale: ref("es") }));
    setRegionalPreferencesSource(() => ({ timeFormat: "h12" }));
    const { input, value } = await mountTime({
      clock: true,
      value: 15.5 * HOUR,
    });
    input.dispatchEvent(new Event("blur"));
    await nextTick();
    expect(value.value).toBe(15.5 * HOUR);
  });
});
