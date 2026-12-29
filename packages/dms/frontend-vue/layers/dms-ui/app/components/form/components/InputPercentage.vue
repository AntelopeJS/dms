<script setup lang="ts">
import type {
  InputNumberProps,
  InputNumberEmits,
  InputNumberSlots,
} from "@nuxt/ui";
import { computed } from "vue";
import { shiftDecimalPoint } from "#dms-core/app/utils/money";
import { isNumber } from "#dms-core/app/utils/type-check";
import { FRACTION_DIGITS_KEPT_AS_TYPED } from "../../../build/utils/numberAdjustment";
import {
  type InputWidth,
  isCompactNumberInput,
} from "../../../build/utils/inputWidth";

interface InputPercentageProps extends InputNumberProps {
  /** As on `InputNumber`; left out, the 0-100 bounds make it compact. */
  width?: InputWidth;
}

const PERCENTAGE_DECIMALS = 2;
const MAX_PERCENTAGE = 100;

const props = withDefaults(defineProps<InputPercentageProps>(), {
  increment: undefined,
  decrement: undefined,
});
const emits = defineEmits<InputNumberEmits>();
const slots = defineSlots<InputNumberSlots>();

const displayValue = computed<
  InputNumberProps["modelValue"],
  InputNumberEmits["update:modelValue"][0]
>({
  get: () => {
    const value = props.modelValue;
    return isNumber(value)
      ? shiftDecimalPoint(value, PERCENTAGE_DECIMALS)
      : value;
  },
  set: (newValue) => {
    if (isNumber(newValue)) {
      emits(
        "update:modelValue",
        shiftDecimalPoint(newValue, -PERCENTAGE_DECIMALS),
      );
    } else {
      emits("update:modelValue", newValue);
    }
  },
});

const bounds = computed(() => ({
  min: props.min ?? 0,
  max: props.max ?? MAX_PERCENTAGE,
}));
const isCompact = computed(() =>
  isCompactNumberInput({ width: props.width, ...bounds.value }),
);

function stepper(name: "increment" | "decrement") {
  return props[name] ?? !!slots[name];
}

function hasStepperAtEnd(): boolean {
  return (
    !!stepper("increment") ||
    (props.orientation === "vertical" && !!stepper("decrement"))
  );
}

const forwardedProps = computed(() => {
  const { width: _width, ...rest } = props;
  return {
    ...rest,
    ...bounds.value,
    modelValue: displayValue.value,
    step: props.step ?? 0.01,
    formatOptions: {
      maximumFractionDigits: FRACTION_DIGITS_KEPT_AS_TYPED,
      ...props.formatOptions,
    },

    stepSnapping: props.stepSnapping ?? false,

    class: "w-full",
  };
});
</script>

<template>
  <div
    class="relative inline-flex"
    :class="[props.class, isCompact && 'sm:max-w-44']"
  >
    <UInputNumber
      v-bind="forwardedProps"
      :increment="stepper('increment')"
      :decrement="stepper('decrement')"
      :ui="{
        ...props.ui,
        base: [hasStepperAtEnd() ? 'pe-14' : 'pe-7', props.ui?.base],
      }"
      @update:model-value="displayValue = $event"
    >
      <template v-for="(_, name) in slots" #[name]="slotProps" :key="name">
        <slot :name="name" v-bind="slotProps" />
      </template>
    </UInputNumber>
    <!-- UInputNumber has no trailing slot. -->
    <span
      class="text-dimmed text-md pointer-events-none absolute inset-y-0 flex items-center"
      :class="hasStepperAtEnd() ? 'end-9' : 'end-2.5'"
      aria-hidden="true"
    >
      %
    </span>
  </div>
</template>
