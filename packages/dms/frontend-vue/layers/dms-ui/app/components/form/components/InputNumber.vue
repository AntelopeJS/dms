<script setup lang="ts">
import type {
  InputNumberProps,
  InputNumberEmits,
  InputNumberSlots,
} from "@nuxt/ui/components/InputNumber.vue";
import { computed, nextTick, watch } from "vue";
import { useForwardPropsEmits } from "reka-ui";
import { useDefaultCurrency } from "#dms-core/app/composables/useDefaultCurrency";
import {
  currencyCodeOf,
  currencyDecimals,
  majorToMinor,
  minorToMajor,
  type MoneyUnit,
} from "#dms-core/app/utils/money";
import { isNumber } from "#dms-core/app/utils/type-check";
import { useControlError } from "../../../composables/form/useControlError";
import { moneyAmountError } from "../../../build/composables/form/moneyAmount";
import {
  BELOW_MIN_MESSAGE,
  numberRangeError,
  numberStepperState,
} from "../../../build/composables/form/numberRange";
import {
  FRACTION_DIGITS_KEPT_AS_TYPED,
  numberAdjustment,
  parseTypedNumber,
} from "../../../build/utils/numberAdjustment";
import {
  type InputWidth,
  isCompactNumberInput,
} from "../../../build/utils/inputWidth";
import type { InputNumberAdjustment } from "../../../types/input-number";

defineOptions({ inheritAttrs: false });

interface InputNumberFieldProps extends InputNumberProps {
  /** Unit after the field ("days"): an i18n key with `$`, or a literal. */
  suffix?: string;
  /**
   * `false` keeps a value typed outside `min` / `max` as typed and reports
   * it as the field's error, instead of clamping it into range on blur.
   */
  clamp?: boolean;
  /**
   * `"compact"` sizes the field for a short number from `sm` up, `"full"`
   * fills the row; left out, a `max` of a few digits makes it compact.
   */
  width?: InputWidth;
  /**
   * `true` puts a typed value on the nearest `step` when the field is left.
   * Off by default: `step` only drives the steppers and the arrow keys, and
   * a value is never rewritten (9,692 kept as 9,692 with steps of 100).
   */
  stepSnapping?: boolean;
  /**
   * ISO 4217 code of the amount a price field holds; unset, the project's
   * currency. Read for the decimals of a `"minor"` amount only.
   */
  currency?: string;
  /**
   * `"minor"`: the value, `min`, `max` and `step` count minor units, and the
   * field shows and reads the amount in the main unit of `currency` (1234
   * shows 12.34 in EUR). An amount typed with more decimals than the currency
   * has is kept as typed and refused under the field, never rounded. Left out
   * or `"major"`, the field holds the number as typed.
   */
  unit?: MoneyUnit;
}

interface InputNumberAdjustEmits {
  /**
   * The field kept another value than the one typed, on leaving it or on
   * Enter: clamped to `min` / `max`, or put on its `step` (`stepSnapping`).
   */
  adjust: [adjustment: InputNumberAdjustment];
}

type InputNumberFieldEmits = InputNumberEmits & InputNumberAdjustEmits;

const props = withDefaults(defineProps<InputNumberFieldProps>(), {
  clamp: true,
  stepSnapping: false,
  increment: undefined,
  decrement: undefined,
});
const emits = defineEmits<InputNumberFieldEmits>();
const slots = defineSlots<InputNumberSlots>();

const forwarded = useForwardPropsEmits(props, emits);
const bounds = computed(() => ({ min: props.min, max: props.max }));

const DEFAULT_MINOR_STEP = 1;

const isMinor = computed(() => props.unit === "minor");
const decimals = computed(() =>
  currencyDecimals(currencyCodeOf(props.currency, useDefaultCurrency())),
);

function inFieldUnit(value: number): number {
  return isMinor.value ? minorToMajor(value, decimals.value) : value;
}

function inModelUnit(value: number): number {
  return isMinor.value ? majorToMinor(value, decimals.value) : value;
}

function optionalNumber<Value extends number | null | undefined>(
  value: Value,
  convert: (value: number) => number,
): Value | number {
  return isNumber(value) ? convert(value) : value;
}

const fieldBounds = computed(() => ({
  min: optionalNumber(props.min, inFieldUnit),
  max: optionalNumber(props.max, inFieldUnit),
}));

const minorUnitProps = computed(() => ({
  modelValue: optionalNumber(props.modelValue, inFieldUnit),
  min: fieldBounds.value.min,
  max: fieldBounds.value.max,
  step: inFieldUnit(props.step ?? DEFAULT_MINOR_STEP),
  formatOptions: {
    ...props.formatOptions,
    minimumFractionDigits: decimals.value,
    maximumFractionDigits: FRACTION_DIGITS_KEPT_AS_TYPED,
  },
  "onUpdate:modelValue": (value: InputNumberEmits["update:modelValue"][0]) =>
    emits("update:modelValue", optionalNumber(value, inModelUnit)),
}));

const inputProps = computed(() => {
  const {
    suffix: _suffix,
    clamp: _clamp,
    width: _width,
    currency: _currency,
    unit: _unit,
    onAdjust: _onAdjust,
    ...forwardedProps
  } = forwarded.value;
  const rest = isMinor.value
    ? { ...forwardedProps, ...minorUnitProps.value }
    : {
        ...forwardedProps,
        formatOptions: {
          maximumFractionDigits: FRACTION_DIGITS_KEPT_AS_TYPED,
          ...props.formatOptions,
        },
      };
  if (props.clamp) return rest;
  const { min: _min, max: _max, ...unbounded } = rest;
  return {
    ...unbounded,
    ...numberStepperState(props.modelValue, bounds.value),
  };
});
const isCompact = computed(() => isCompactNumberInput(props));
const { processI18n } = useTranslation();
const { locale } = useI18n();

const DEFAULT_ORIENTATION = "vertical";

const orientation = computed(() => props.orientation ?? DEFAULT_ORIENTATION);
const hasStepperAtEnd = computed(
  () =>
    props.increment !== false ||
    (orientation.value === "vertical" && props.decrement !== false),
);

const SUFFIX_BASE_CLASS = "pe-[calc(var(--dms-field-suffix-width)+2.375rem)]";
const SUFFIX_ALONE_BASE_CLASS =
  "pe-[calc(var(--dms-field-suffix-width)+1.25rem)]";
const suffixText = computed(() =>
  props.suffix ? processI18n(props.suffix) : "",
);
const suffixStyle = computed(() =>
  suffixText.value
    ? { "--dms-field-suffix-width": `${suffixText.value.length}ch` }
    : undefined,
);
const fieldUi = computed(() =>
  suffixText.value
    ? {
        ...props.ui,
        base: [
          props.ui?.base,
          hasStepperAtEnd.value ? SUFFIX_BASE_CLASS : SUFFIX_ALONE_BASE_CLASS,
        ],
      }
    : props.ui,
);

function stepper(
  option: InputNumberProps["increment"],
): InputNumberProps["increment"] {
  if (option === false) return false;
  return { color: "neutral", ...(option !== true && option) };
}

const { report } = useControlError();

function onIncomingText(event: InputEvent): void {
  if (!props.clamp) return;
  const text = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
  if (!text) return;
  const refusesNegative = props.min !== undefined && props.min >= 0;
  report(refusesNegative && text.includes("-") ? BELOW_MIN_MESSAGE : undefined);
}

const valueError = computed(
  () =>
    (isMinor.value ? moneyAmountError(props.modelValue) : undefined) ??
    (props.clamp
      ? undefined
      : numberRangeError(props.modelValue, bounds.value)),
);

watch(
  valueError,
  (message) => {
    if (isMinor.value || !props.clamp) report(message);
  },
  { immediate: true },
);

let typedText: string | null = null;
let settledValue: number | null | undefined;

function onTyped(event: Event): void {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  typedText = input.value;
  settledValue = undefined;
}

function onSettledValue(value: number | null | undefined): void {
  settledValue = value;
}

function redraw(input: HTMLInputElement): void {
  input.dispatchEvent(new Event("change"));
}

/** Once the field applied the typed text: on leaving it, or on Enter. */
async function settle(event: Event): Promise<void> {
  report(valueError.value);
  if (typedText === null) return;
  const text = typedText;
  typedText = null;
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  await nextTick();
  const typed = parseTypedNumber(text, props.locale ?? locale.value);
  const kept =
    settledValue === undefined
      ? optionalNumber(props.modelValue, inFieldUnit)
      : settledValue;
  const adjustment = numberAdjustment(
    typed,
    kept,
    props.clamp ? fieldBounds.value : {},
  );
  if (!adjustment) return;
  emits("adjust", {
    ...adjustment,
    typed: inModelUnit(adjustment.typed),
    value: inModelUnit(adjustment.value),
  });
  redraw(input);
}
</script>

<template>
  <div
    :class="suffixText ? 'relative flex items-center' : 'contents'"
    :style="suffixStyle"
    @beforeinput.capture="onIncomingText"
    @input="onTyped"
    @keydown.enter="settle"
  >
    <UInputNumber
      v-bind="{ ...inputProps, ...$attrs }"
      :class="[suffixText && 'min-w-0 flex-1', isCompact && 'sm:max-w-44']"
      :ui="fieldUi"
      :orientation="orientation"
      :increment="stepper(props.increment)"
      :decrement="stepper(props.decrement)"
      @blur="settle"
      @update:model-value="onSettledValue"
    >
      <template v-for="(_, name) in slots" #[name]="slotProps" :key="name">
        <slot :name="name" v-bind="slotProps" />
      </template>
    </UInputNumber>
    <span
      v-if="suffixText"
      class="text-muted text-md pointer-events-none absolute inset-y-0 flex items-center whitespace-nowrap"
      :class="hasStepperAtEnd ? 'end-8' : 'end-2.5'"
      data-field-suffix
    >
      {{ suffixText }}
    </span>
  </div>
</template>
