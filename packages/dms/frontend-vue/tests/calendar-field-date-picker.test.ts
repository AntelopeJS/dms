// @vitest-environment jsdom
import "./helpers/vue-globals";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  watch,
  type App,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useFormField } from "@nuxt/ui/composables/useFormField";
import CalendarFieldInput from "../layers/dms-ui/app/build/components/calendar/CalendarFieldInput.vue";
import DatePicker from "../layers/dms-ui/app/components/form/components/DatePicker.vue";

let app: App | undefined;

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref(null) }));
  vi.stubGlobal("useFormField", useFormField);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** Mounts a custom datetime field with its picker open. */
async function mountPicker(value: string | null) {
  const errors: string[] = [];
  app = createApp({
    render: () =>
      h(CalendarFieldInput, {
        id: "reminder",
        field: {
          id: "reminder",
          label: "Reminder",
          kind: "datetime",
          options: [],
          required: false,
        },
        modelValue: value && { day: value, minutes: 480 },
        allDay: false,
        invalid: false,
      }),
  });
  app.config.errorHandler = (error) => errors.push(String(error));
  app.component("DmsDatePicker", DatePicker);
  app.component("DmsInputTime", defineComponent({ render: () => h("input") }));
  app.component("UButton", defineComponent({ render: () => h("button") }));
  app.component(
    "UPopover",
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h("div", slots.content?.()),
    }),
  );
  app.component(
    "UCalendar",
    defineComponent({ render: () => h("div", { "data-days": "" }) }),
  );
  const host = document.createElement("div");
  document.body.append(host);
  app.mount(host);
  await nextTick();
  return { errors, days: host.querySelectorAll("[data-days]").length };
}

it.each([
  ["empty", null],
  ["filled", "2026-10-26"],
])(
  "draws the days of a datetime field: %s (fails when an empty day reaches the picker as text)",
  async (_name, value) => {
    expect(await mountPicker(value)).toEqual({ errors: [], days: 1 });
  },
);
