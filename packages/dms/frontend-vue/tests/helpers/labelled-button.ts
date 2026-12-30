import { defineComponent, h } from "vue";

/** Stub for `UButton` forwarding `disabled`, `aria-label`, `data-to`, attrs, click events, and slot/label content. */
export const LabelledButton = defineComponent({
  inheritAttrs: false,
  props: {
    label: { type: String, default: undefined },
    ariaLabel: { type: String, default: undefined },
    to: { type: String, default: undefined },
    disabled: Boolean,
  },
  emits: ["click"],
  setup:
    (props, { attrs, emit, slots }) =>
    () =>
      h(
        "button",
        {
          ...attrs,
          disabled: props.disabled,
          "aria-label": props.ariaLabel ?? attrs["aria-label"],
          "data-to": props.to,
          onClick: () => emit("click"),
        },
        slots.default?.() ?? props.label,
      ),
});
