import { defineComponent, h } from "vue";

/** Minimal `UButton` stub for header-action tests. */
export const HeaderButtonStub = defineComponent({
  props: { label: String, disabled: Boolean, onClick: Function, to: String },
  setup: (props) => () =>
    h(
      "button",
      {
        disabled: props.disabled,
        "data-to": props.to,
        onClick: () => {
          props.onClick?.();
        },
      },
      props.label,
    ),
});
