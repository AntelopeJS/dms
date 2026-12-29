import { startOfMonth, type CalendarDate } from "@internationalized/date";
import {
  defineComponent,
  h,
  type Component,
  type FunctionalComponent,
} from "vue";

/** A component drawing a `div` with its default slot, named by `data-stub`. */
export const slotStub = (name: string) =>
  defineComponent({
    name,
    inheritAttrs: false,
    setup:
      (_props, { attrs, slots }) =>
      () =>
        h("div", { ...attrs, "data-stub": name }, slots.default?.()),
  });

export const UButton = defineComponent({
  inheritAttrs: false,
  props: {
    label: { type: String, default: undefined },
    type: { type: String, default: "button" },
    disabled: { type: Boolean, default: false },
  },
  setup:
    (props, { attrs, slots }) =>
    () =>
      h("button", { ...attrs, type: props.type, disabled: props.disabled }, [
        props.label,
        slots.default?.(),
      ]),
});

/** The grid table atom: a table with the rows of its header and body slots. */
export const DmsGridTable = defineComponent({
  inheritAttrs: false,
  setup:
    (_props, { attrs, slots }) =>
    () =>
      h("table", attrs, [
        slots.thead ? h("thead", slots.thead()) : null,
        h("tbody", slots.tbody?.()),
      ]),
});

/** The text input of Nuxt UI: what is typed, then the blur. */
export const UInput = defineComponent({
  inheritAttrs: false,
  props: {
    modelValue: { type: String, default: undefined },
    size: { type: String, default: undefined },
    icon: { type: String, default: undefined },
  },
  emits: ["update:modelValue", "blur"],
  setup:
    (props, { attrs, emit }) =>
    () =>
      h("input", {
        ...attrs,
        value: props.modelValue ?? "",
        onInput: (event: Event) =>
          emit(
            "update:modelValue",
            event.target instanceof HTMLInputElement ? event.target.value : "",
          ),
        onBlur: () => emit("blur"),
      }),
});

/** The switch of the DMS: a checkbox that tells what it is turned to. */
const DmsInputSwitch = defineComponent({
  inheritAttrs: false,
  props: { modelValue: { type: Boolean, default: false } },
  emits: ["update:modelValue"],
  setup:
    (props, { attrs, emit }) =>
    () =>
      h("input", {
        ...attrs,
        type: "checkbox",
        checked: props.modelValue,
        onChange: (event: Event) =>
          emit(
            "update:modelValue",
            event.target instanceof HTMLInputElement && event.target.checked,
          ),
      }),
});

/** A field with its label, its control and the error under it. */
export const UFormField = defineComponent({
  props: {
    label: { type: String, default: undefined },
    error: { type: String, default: undefined },
    name: { type: String, default: undefined },
    required: { type: Boolean, default: false },
  },
  setup:
    (props, { slots, attrs }) =>
    () =>
      h("div", { ...attrs, "data-form-field": props.name }, [
        h("label", props.label),
        slots.default?.(),
        props.error
          ? h(
              "p",
              { role: "alert", "data-field-error": props.name },
              props.error,
            )
          : null,
      ]),
});

/** A popover: its trigger, which toggles it, and its content while it is open. */
export const UPopover = defineComponent({
  props: { open: { type: Boolean, default: false } },
  emits: ["update:open"],
  setup:
    (props, { slots, emit }) =>
    () =>
      h("div", { "data-popover": "" }, [
        h(
          "div",
          {
            "data-popover-trigger": "",
            onClick: () => emit("update:open", !props.open),
          },
          slots.default?.(),
        ),
        props.open ? slots.content?.() : null,
      ]),
});

/** A view switcher: a button per item, the picked one pressed. */
export const DmsSegmentedControl = defineComponent({
  inheritAttrs: false,
  props: {
    items: { type: Array<{ label: string; value: string }>, default: () => [] },
    modelValue: { type: String, default: undefined },
  },
  emits: ["update:modelValue"],
  setup:
    (props, { attrs, emit }) =>
    () =>
      h(
        "div",
        attrs,
        props.items.map((item) =>
          h(
            "button",
            {
              type: "button",
              "data-segment": item.value,
              "aria-pressed": item.value === props.modelValue,
              onClick: () => emit("update:modelValue", item.value),
            },
            item.label,
          ),
        ),
      ),
});

/** A select listing its items, `value` on the option; an item without one picks nothing, as `value-key` does. */
export const USelectMenu = defineComponent({
  inheritAttrs: false,
  props: {
    items: {
      type: Array<{ label: string; value?: string }>,
      default: () => [],
    },
    modelValue: { type: String, default: undefined },
    size: { type: String, default: undefined },
    valueKey: { type: String, default: undefined },
    multiple: { type: Boolean, default: false },
  },
  emits: ["update:modelValue"],
  setup:
    (props, { attrs, emit }) =>
    () =>
      h(
        "select",
        {
          ...attrs,
          value: props.modelValue,
          onChange: (event: Event) => {
            if (event.target instanceof HTMLSelectElement)
              emit("update:modelValue", event.target.value || undefined);
          },
        },
        [
          h("option", { value: "" }),
          ...props.items.map((item) =>
            h("option", { value: item.value ?? "" }, item.label),
          ),
        ],
      ),
});

/** A select of the DMS: an option per item, a click toggles it in a multiple select, else picks it. */
const DmsInputSelect = defineComponent({
  inheritAttrs: false,
  props: {
    items: { type: Array<{ label: string; value: string }>, default: () => [] },
    modelValue: { type: [String, Array], default: undefined },
    multiple: { type: Boolean, default: false },
  },
  emits: ["update:modelValue"],
  setup:
    (props, { attrs, emit }) =>
    () => {
      const held = Array.isArray(props.modelValue) ? props.modelValue : [];
      return h(
        "div",
        {
          ...attrs,
          "data-stub": "DmsInputSelect",
          "data-multiple": String(props.multiple),
        },
        props.items.map((item) =>
          h(
            "button",
            {
              type: "button",
              "data-option": item.value,
              "aria-pressed": props.multiple
                ? held.includes(item.value)
                : item.value === props.modelValue,
              onClick: () =>
                emit(
                  "update:modelValue",
                  props.multiple
                    ? held.includes(item.value)
                      ? held.filter((value) => value !== item.value)
                      : [...held, item.value]
                    : item.value,
                ),
            },
            item.label,
          ),
        ),
      );
    },
});

const typedInput = (tag: "input" | "textarea", type?: string) =>
  defineComponent({
    inheritAttrs: false,
    props: { modelValue: { type: String, default: undefined } },
    emits: ["update:modelValue"],
    setup:
      (props, { attrs, emit }) =>
      () =>
        h(tag, {
          ...attrs,
          type,
          value: props.modelValue ?? "",
          onInput: (event: Event) =>
            emit(
              "update:modelValue",
              event.target instanceof HTMLInputElement ||
                event.target instanceof HTMLTextAreaElement
                ? event.target.value
                : "",
            ),
        }),
  });

/** The guests the relation stand-in offers: a pick is the id of one. */
export const GUEST_IDS = ["g1", "g2"];

/**
 * The relation picker of the DMS: async to set up, as the real one is, so it
 * draws only under a `<Suspense>`. It shows the props it received and offers a
 * pick of each guest and a clear.
 */
const DmsInputRelation = defineComponent({
  inheritAttrs: false,
  props: {
    searchUrl: { type: String, default: undefined },
    keyMapping: { type: Object, default: undefined },
    modelValue: { type: [String, Number], default: undefined },
    placeholder: { type: String, default: undefined },
    color: { type: String, default: undefined },
  },
  emits: ["update:modelValue"],
  async setup(props, { attrs, emit }) {
    await Promise.resolve();
    return () =>
      h(
        "div",
        {
          ...attrs,
          "data-stub": "DmsInputRelation",
          "data-search-url": props.searchUrl,
          "data-key-mapping": JSON.stringify(props.keyMapping ?? null),
          "data-value": props.modelValue ?? "",
          "data-placeholder": props.placeholder,
          "data-color": props.color,
        },
        [
          ...GUEST_IDS.map((id) =>
            h("button", {
              type: "button",
              "data-pick": id,
              onClick: () => emit("update:modelValue", id),
            }),
          ),
          h("button", {
            type: "button",
            "data-clear": "",
            onClick: () => emit("update:modelValue", undefined),
          }),
        ],
      );
  },
});

/** The days of the month of its value, each drawn by the `day` slot. */
const DmsInputCalendar: FunctionalComponent<{ modelValue: CalendarDate }> = (
  { modelValue },
  { slots },
) => {
  const first = startOfMonth(modelValue);
  const days = modelValue.calendar.getDaysInMonth(modelValue);
  return Array.from({ length: days }, (_, index) => {
    const day = first.add({ days: index });
    return h("div", { "data-stub-day": day.toString() }, slots.day?.({ day }));
  });
};
DmsInputCalendar.props = ["modelValue"];

/** The DMS inputs the form draws but the time input, which is the real one. */
export const DMS_STAND_INS = {
  DmsInputText: typedInput("input", "text"),
  DmsInputTextarea: typedInput("textarea"),
  DmsDatePicker: typedInput("input", "date"),
  DmsInputSwitch,
  DmsInputSelect,
  DmsInputRelation,
  DmsRichText: slotStub("DmsRichText"),
  DmsInputCalendar,
  DmsSegmentedControl,
  DmsGridTable,
} satisfies Record<string, Component>;

/** A tooltip that draws its content beside its trigger, as a tooltip that is open does. */
export const UOpenTooltip = defineComponent({
  name: "UTooltip",
  inheritAttrs: false,
  setup:
    (_props, { attrs, slots }) =>
    () =>
      h("div", { ...attrs, "data-stub": "UTooltip" }, [
        slots.default?.(),
        h("div", { "data-stub-tooltip": "" }, slots.content?.()),
      ]),
});

/** The Nuxt UI components drawn as a plain slot. */
const SLOT_STUBS = [
  "UTooltip",
  "UIcon",
  "UBadge",
  "UAvatar",
  "USkeleton",
  "UAlert",
  "UKbd",
  "URadioGroup",
];

/** The Nuxt UI components drawn as a plain slot, the tooltip with its content when `tooltips` is on. */
export const slotStubsOf = (tooltips: boolean): Array<[string, Component]> =>
  SLOT_STUBS.map((name) => [
    name,
    tooltips && name === "UTooltip" ? UOpenTooltip : slotStub(name),
  ]);
