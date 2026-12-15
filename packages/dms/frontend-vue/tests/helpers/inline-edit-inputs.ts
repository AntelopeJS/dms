import { defineComponent, h } from "vue";

/** The stand-ins of the DMS inputs a cell edits with, by component name. */
const TextInput = defineComponent({
  props: { modelValue: { type: null, default: undefined } },
  emits: ["update:modelValue"],
  setup:
    (props, { emit }) =>
    () =>
      h("input", {
        value: props.modelValue ?? "",
        onInput: (event: Event) =>
          event.target instanceof HTMLInputElement &&
          emit("update:modelValue", event.target.value),
      }),
});

const NumberInput = defineComponent({
  props: { modelValue: { type: null, default: undefined } },
  emits: ["update:modelValue"],
  setup:
    (props, { emit }) =>
    () =>
      h("input", {
        inputmode: "decimal",
        value: props.modelValue ?? "",
        onInput: (event: Event) =>
          event.target instanceof HTMLInputElement &&
          emit("update:modelValue", Number(event.target.value)),
      }),
});

const SwitchInput = defineComponent({
  props: { modelValue: { type: null, default: undefined } },
  emits: ["update:modelValue"],
  setup:
    (props, { emit }) =>
    () =>
      h("input", {
        type: "checkbox",
        checked: props.modelValue === true,
        onChange: (event: Event) =>
          event.target instanceof HTMLInputElement &&
          emit("update:modelValue", event.target.checked),
      }),
});

const SelectInput = defineComponent({
  props: { modelValue: { type: null, default: undefined } },
  emits: ["update:modelValue"],
  setup:
    (props, { emit }) =>
    () =>
      h(
        "select",
        {
          value: props.modelValue ?? "",
          onChange: (event: Event) =>
            event.target instanceof HTMLSelectElement &&
            emit("update:modelValue", event.target.value),
        },
        ["draft", "published"].map((value) => h("option", { value }, value)),
      ),
});

const INPUTS = new Map([
  ["dms-input-text", TextInput],
  ["dms-input-number", NumberInput],
  ["dms-input-switch", SwitchInput],
  ["dms-input-select", SelectInput],
]);

/** The stand-in of the DMS input named `name`, if it has one. */
export const standInInput = (name: string) => INPUTS.get(name);
