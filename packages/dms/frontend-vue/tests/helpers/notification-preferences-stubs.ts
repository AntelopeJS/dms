import { defineComponent, h } from "vue";

/** Stub rendering default and footer slots inside a `div`. */
export const PanelPassthrough = defineComponent({
  setup:
    (_props, { slots }) =>
    () =>
      h("div", [slots.default?.(), slots.footer?.()]),
});

/** Stub rendering `content` slot only when `open` is true. */
export const CollapsibleStub = defineComponent({
  props: { open: Boolean },
  setup:
    (props, { slots }) =>
    () =>
      h("div", props.open ? slots.content?.() : []),
});
