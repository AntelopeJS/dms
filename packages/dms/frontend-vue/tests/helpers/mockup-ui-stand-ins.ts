import { defineComponent, h, ref, watch } from "vue";

/** Stands in for Nuxt UI's link: an anchor on its `to` or `href`. */
export const ULink = defineComponent({
  name: "ULink",
  inheritAttrs: false,
  props: {
    to: { type: null, default: undefined },
    href: { type: null, default: undefined },
    raw: { type: null, default: undefined },
    external: { type: null, default: undefined },
  },
  setup(props, { slots, attrs }) {
    return () =>
      h("a", { ...attrs, href: props.href ?? props.to }, slots.default?.());
  },
});

/** Stands in for Nuxt UI's slider: a range input that emits its number on input. */
export const USlider = defineComponent({
  name: "USlider",
  inheritAttrs: false,
  props: {
    modelValue: { type: null, default: undefined },
    min: { type: null, default: undefined },
    max: { type: null, default: undefined },
    step: { type: null, default: undefined },
    ui: { type: null, default: undefined },
  },
  emits: ["update:modelValue"],
  setup(props, { emit, attrs }) {
    return () =>
      h("input", {
        ...attrs,
        type: "range",
        value: props.modelValue,
        min: props.min,
        max: props.max,
        step: props.step,
        onInput: (event: Event) => {
          if (event.target instanceof HTMLInputElement) {
            emit("update:modelValue", Number(event.target.value));
          }
        },
      });
  },
});

/** Stands in for Nuxt UI's colour picker: a colour input that emits its hex on input. */
export const UColorPicker = defineComponent({
  name: "UColorPicker",
  inheritAttrs: false,
  props: { modelValue: { type: null, default: undefined } },
  emits: ["update:modelValue"],
  setup(props, { emit, attrs }) {
    return () =>
      h("input", {
        ...attrs,
        type: "color",
        value: props.modelValue,
        onInput: (event: Event) => {
          if (event.target instanceof HTMLInputElement) {
            emit("update:modelValue", event.target.value);
          }
        },
      });
  },
});

/** Stands in for Nuxt UI's collapsible: its trigger toggles the content slot, drawn only while open. */
export const UCollapsible = defineComponent({
  name: "UCollapsible",
  inheritAttrs: false,
  props: { open: { type: Boolean, default: false } },
  emits: ["update:open"],
  setup(props, { emit, slots, attrs }) {
    const isOpen = ref(props.open);
    watch(
      () => props.open,
      (next) => {
        isOpen.value = next;
      },
    );
    const toggle = (): void => {
      isOpen.value = !isOpen.value;
      emit("update:open", isOpen.value);
    };
    return () =>
      h("div", { ...attrs, "data-state": isOpen.value ? "open" : "closed" }, [
        h("div", { onClick: toggle }, slots.default?.()),
        isOpen.value ? slots.content?.() : null,
      ]);
  },
});

/** Stands in for Nuxt UI's form field: its label, then its control. */
export const UFormField = defineComponent({
  name: "UFormField",
  props: { label: { type: String, default: "" } },
  setup(props, { slots }) {
    return () => h("div", [h("label", props.label), slots.default?.()]);
  },
});
