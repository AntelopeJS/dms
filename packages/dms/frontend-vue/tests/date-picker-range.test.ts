// @vitest-environment jsdom
/**
 * Two date pickers holding one range: they show it in either shape it is
 * stored in, and are one field of their form.
 *
 * @packageDocumentation
 */
import * as vue from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Button from "@nuxt/ui/components/Button.vue";
import Calendar from "@nuxt/ui/components/Calendar.vue";
import Popover from "@nuxt/ui/components/Popover.vue";
import {
  formBusInjectionKey,
  formFieldInjectionKey,
} from "@nuxt/ui/composables/useFormField";
import DatePicker from "../layers/dms-ui/app/components/form/components/DatePicker.vue";
import DatePickerRange from "../layers/dms-ui/app/components/form/components/DatePickerRange.vue";
import { formatDate } from "../layers/dms-core/app/utils/formatter";
import { defined } from "./helpers/defined";

type Range = InstanceType<typeof DatePickerRange>["$props"]["modelValue"];
type FormBus =
  typeof formBusInjectionKey extends vue.InjectionKey<infer Bus> ? Bus : never;

const range = vue.ref<Range>();
const formEvents: Array<Parameters<FormBus["emit"]>[0]> = [];
let app: vue.App;
let host: HTMLElement;

const triggers = () =>
  [...host.querySelectorAll("button")].map((button) =>
    button.textContent?.trim(),
  );

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  await vue.nextTick();
}

async function toggle(index: number) {
  defined(host.querySelectorAll("button")[index]).click();
  await settle();
}

/** Picks the first day the open calendar offers. */
async function pickDay() {
  defined(
    document.querySelector<HTMLElement>(
      "[data-reka-calendar-cell-trigger]:not([data-disabled])",
    ),
  ).click();
  await settle();
}

beforeEach(async () => {
  for (const [name, value] of Object.entries(vue)) vi.stubGlobal(name, value);
  vi.stubGlobal("useDmsUserSession", () => ({ user: vue.ref(null) }));
  vi.stubGlobal("formatDate", formatDate);
  vi.stubGlobal("useI18n", () => ({ t: String, locale: vue.ref("en-GB") }));
  range.value = undefined;
  formEvents.length = 0;
  host = document.body.appendChild(document.createElement("div"));
  app = vue.createApp(() =>
    vue.h(DatePickerRange, {
      id: "period",
      modelValue: range.value,
      "onUpdate:modelValue": (value: Range) => {
        range.value = value;
      },
    }),
  );
  for (const [name, component] of Object.entries({
    UButton: Button,
    UCalendar: Calendar,
    UPopover: Popover,
    DmsDatePicker: DatePicker,
  }))
    app.component(name, component);
  app.provide(
    formFieldInjectionKey,
    vue.computed(() => ({
      name: "period",
      ariaId: "period",
      error: "This field is required.",
    })),
  );
  app.provide(formBusInjectionKey, {
    on: () => () => {},
    once: () => () => {},
    off: () => {},
    reset: () => {},
    emit: (event) => formEvents.push(event),
  } satisfies FormBus);
  app.mount(host);
  await settle();
});

afterEach(() => {
  app.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

const SAVED_RANGES: ReadonlyArray<{ source: string; saved: Range }> = [
  { source: "a pair", saved: ["2026-03-02", "2026-03-09"] },
  {
    source: "the { start, end } a range DateType saves",
    saved: { start: "2026-03-02T00:00:00.000Z", end: "2026-03-09" },
  },
];

it.each(SAVED_RANGES)("shows a range saved as $source", async ({ saved }) => {
  range.value = saved;
  await settle();
  expect(triggers()).toEqual(["02 March 2026", "09 March 2026"]);
});

it("tells the form it was left empty, and ties both buttons to the error (fails when a required range closed empty shows nothing before the submit)", async () => {
  await toggle(0);
  await toggle(0);
  expect(formEvents).toEqual([{ type: "blur", name: "period" }]);
  expect(
    [...host.querySelectorAll("button")].map((button) =>
      button.getAttribute("aria-describedby"),
    ),
  ).toEqual(["period-error", "period-error"]);
});

it("lets the form judge the range once both ends are picked, not after the first (fails when a range being picked is refused)", async () => {
  await toggle(0);
  await pickDay();
  expect(Array.isArray(range.value) && range.value[1]).toBe(undefined);
  expect(formEvents).toEqual([]);
  await toggle(1);
  await pickDay();
  expect(formEvents.map((event) => event?.type)).toEqual(["change", "blur"]);
});
