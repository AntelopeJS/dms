// @vitest-environment jsdom
/**
 * The date picker closes once the day is picked, as a select closes on its
 * pick; a range closes on its end, a multiple picker stays open for more.
 * Its calendar is named in the user's language.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type App,
  type Component,
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  watch,
} from "vue";
import { CalendarDate } from "@internationalized/date";
import {
  formFieldInjectionKey,
  useFormField,
} from "@nuxt/ui/composables/useFormField";
import { FORM_CONTROL_ERRORS_KEY } from "../layers/dms-ui/app/entries/composables/form/formControlErrors";
import {
  isFunction,
  isObject,
  isString,
} from "../layers/dms-core/app/utils/type-check";
import type { CalendarProps } from "@nuxt/ui/components/Calendar.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;
let host: HTMLDivElement;
type PickedValue =
  | CalendarDate
  | CalendarDate[]
  | { start: CalendarDate; end: CalendarDate | undefined };

let pick: (value: PickedValue) => void = () => {};
let calendarLabel: unknown;

async function flush(): Promise<void> {
  for (let tick = 0; tick < 4; tick++) await nextTick();
}

const Popover = defineComponent({
  props: { open: Boolean },
  emits: ["update:open"],
  setup:
    (props, { slots, emit }) =>
    () =>
      h("div", { "data-open": String(props.open) }, [
        h("button", {
          "data-toggle": "",
          onClick: () => emit("update:open", !props.open),
        }),
        slots.content?.(),
      ]),
});

const Calendar = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs }) {
    calendarLabel = attrs["calendar-label"];
    pick = (value) => {
      const listener = attrs["onUpdate:modelValue"];
      if (!isFunction(listener))
        throw new Error("The picker received no update listener");
      listener(value);
    };
    return () => h("div");
  },
});

interface StoredRange {
  start: string | undefined;
  end: string | undefined;
}

const stored = ref<StoredRange | null>();
const fieldError = ref<string>();

async function mount(
  props: Pick<CalendarProps<boolean, boolean>, "range" | "multiple"> = {},
) {
  const picker =
    await import("../layers/dms-ui/app/components/form/components/DatePicker.vue");
  const DatePicker: Component = picker.default;
  app = createApp({
    render: () =>
      h(DatePicker, {
        id: "due",
        ...props,
        modelValue: stored.value,
        "onUpdate:modelValue": (value: StoredRange | null) => {
          stored.value = value;
        },
      }),
  });
  app.provide(
    formFieldInjectionKey,
    computed(() => ({ name: "due", ariaId: "due" })),
  );
  app.provide(FORM_CONTROL_ERRORS_KEY, {
    report: (_fieldId: string, message: string | undefined) => {
      fieldError.value = message;
    },
  });
  app.component("UPopover", Popover);
  app.component("UButton", defineComponent({ setup: () => () => null }));
  app.component("UCalendar", Calendar);
  app.mount(host);
  await flush();
  defined(host.querySelector<HTMLButtonElement>("[data-toggle]")).click();
  await flush();
}

const isOpen = () =>
  defined(host.querySelector("[data-open]")).getAttribute("data-open");
const day = (date: number) => new CalendarDate(2026, 10, date);

beforeEach(() => {
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref(null) }));
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useFormField", useFormField);
  vi.stubGlobal("isString", isString);
  vi.stubGlobal(
    "isObject",
    <Value>(value: Value) => isObject(value) && value !== null,
  );
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
  stored.value = undefined;
  fieldError.value = undefined;
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("the date picker", () => {
  it("closes once a day is picked", async () => {
    await mount();
    expect(isOpen()).toBe("true");
    pick(day(18));
    await flush();
    expect(isOpen()).toBe("false");
  });

  it("stays open on a range's start, and closes on its end", async () => {
    await mount({ range: true });
    pick({ start: day(18), end: undefined });
    await flush();
    expect(isOpen()).toBe("true");
    pick({ start: day(18), end: day(20) });
    await flush();
    expect(isOpen()).toBe("false");
  });

  it.each([
    { saved: { start: "2026-10-01", end: "2026-10-05" } },
    { saved: null },
  ])(
    "drops the error of a half-picked range once the form puts $saved back",
    async ({ saved }) => {
      stored.value = saved;
      await mount({ range: true });
      pick({ start: day(18), end: undefined });
      await flush();
      defined(host.querySelector<HTMLButtonElement>("[data-toggle]")).click();
      await flush();
      expect(fieldError.value).toBe("$dms.field_errors.range_incomplete");
      stored.value = saved;
      await flush();
      expect(fieldError.value).toBeUndefined();
    },
  );

  it("names its calendar in the user's language, not the library's English default", async () => {
    await mount();
    expect(calendarLabel).toBe("dms.form.select_date");
  });

  it("stays open for the next day of a multiple pick", async () => {
    await mount({ multiple: true });
    pick([day(18)]);
    await flush();
    expect(isOpen()).toBe("true");
  });
});
