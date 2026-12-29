import { defineComponent, h } from "vue";

/** Stub component that renders only its default slot inside a `div`. */
export const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

/** Stub component that renders only its default slot inside a `span`. */
export const SpanPassthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("span", slots.default?.()),
});
