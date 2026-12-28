// @vitest-environment jsdom
import * as vue from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Calendar from "@nuxt/ui/components/Calendar.vue";
import RadioGroup from "@nuxt/ui/components/RadioGroup.vue";
import Switch from "@nuxt/ui/components/Switch.vue";
import Textarea from "@nuxt/ui/components/Textarea.vue";
import { CalendarDate, type DateValue } from "@internationalized/date";
import InputCalendar from "../layers/dms-ui/app/components/form/components/InputCalendar.vue";
import InputRadioGroup from "../layers/dms-ui/app/components/form/components/RadioGroup.vue";
import InputSwitch from "../layers/dms-ui/app/components/form/components/InputSwitch.vue";
import InputTextarea from "../layers/dms-ui/app/components/form/components/InputTextarea.vue";

let app: vue.App | undefined;

beforeEach(() => {
  for (const [name, value] of Object.entries(vue)) vi.stubGlobal(name, value);
  vi.stubGlobal("useDmsUserSession", () => ({ user: vue.ref(null) }));
  vi.stubGlobal("useI18n", () => ({ locale: vue.ref("en-GB") }));
});

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it.each<{ input: string; draw: () => vue.VNode }>([
  {
    input: "calendar",
    draw: () =>
      vue.h(
        InputCalendar<false, false>,
        { modelValue: new CalendarDate(2026, 3, 9) },
        {
          day: ({ day }: { day: DateValue }) =>
            day.day === 9 ? "filled slot" : String(day.day),
        },
      ),
  },
  {
    input: "switch",
    draw: () => vue.h(InputSwitch, null, { label: () => "filled slot" }),
  },
  {
    input: "radio group",
    draw: () =>
      vue.h(InputRadioGroup, { items: ["a"] }, { label: () => "filled slot" }),
  },
  {
    input: "text area",
    draw: () => vue.h(InputTextarea, null, { trailing: () => "filled slot" }),
  },
  {
    input: "text area with a counter",
    draw: () =>
      vue.h(
        InputTextarea,
        { showCount: true },
        { trailing: () => "filled slot" },
      ),
  },
])("draws the slot a caller fills on a $input", async ({ draw }) => {
  app = vue.createApp(draw);
  app.config.globalProperties.$t = String;
  app
    .component("UCalendar", Calendar)
    .component("URadioGroup", RadioGroup)
    .component("USwitch", Switch)
    .component("UTextarea", Textarea);
  const host = document.createElement("div");
  app.mount(host);
  await vue.nextTick();
  expect(host.textContent).toContain("filled slot");
});
