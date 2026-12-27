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

const props = defineProps<InputPercentageProps>();
const emits = defineEmits<InputNumberEmits>();
defineSlots<InputNumberSlots>();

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
    ui: { ...props.ui, base: ["pe-7", props.ui?.base] },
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
      @update:model-value="displayValue = $event"
    />
    <!-- UInputNumber has no trailing slot. -->
    <span
      class="text-dimmed text-md pointer-events-none absolute inset-y-0 end-2.5 flex items-center"
      aria-hidden="true"
    >
      %
    </span>
  </div>
</template>
