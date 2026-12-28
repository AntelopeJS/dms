<script setup lang="ts">
import { formBusInjectionKey } from "@nuxt/ui/composables/useFormField";

interface DatePickerRangeProps {
  id?: string;
  minDate?: string;
  maxDate?: string;
  disabled?: boolean;
  /** `error` marks both ends invalid (UFormField sets it from the field). */
  color?: string;
}

const props = defineProps<DatePickerRangeProps>();

type RangeEnd = string | undefined;
/** The pair the pickers write, or the `{ start, end }` a range `DateType` saves. */
type RangeValue =
  [RangeEnd, RangeEnd] | { start?: RangeEnd; end?: RangeEnd } | null;

const modelValue = defineModel<RangeValue>();

const ends = computed(() => {
  const range = modelValue.value;
  return Array.isArray(range)
    ? { start: range[0], end: range[1] }
    : { start: range?.start, end: range?.end };
});

const startValue = computed({
  get: () => ends.value.start,
  set: (value: string | undefined | null) => {
    emitRange(value ?? undefined, endValue.value);
  },
});

const endValue = computed({
  get: () => ends.value.end,
  set: (value: string | undefined | null) => {
    emitRange(startValue.value, value ?? undefined);
  },
});

function emitRange(start: string | undefined, end: string | undefined) {
  if (!start && !end) {
    modelValue.value = undefined;
    return;
  }
  modelValue.value = [start, end];
}

const { t } = useI18n();

const pickerColor = computed(() =>
  props.color === "error" ? "error" : undefined,
);

/** Each picker reports to the form field itself. The form hears it once the range is whole or empty: with one end to pick, it would refuse the range. */
const formBus = inject(formBusInjectionKey, undefined);
if (formBus) {
  provide(formBusInjectionKey, {
    ...formBus,
    emit: (event) =>
      void nextTick(() => {
        if (!startValue.value === !endValue.value) formBus.emit(event);
      }),
  });
}
</script>

<template>
  <div class="flex items-center gap-2">
    <DmsDatePicker
      :id="props.id"
      v-model="startValue"
      :color="pickerColor"
      :min-date="props.minDate"
      :max-date="endValue || props.maxDate"
      :disabled="props.disabled"
      class="flex-1"
    />
    <span class="text-dimmed shrink-0 text-sm">
      {{ t("dms.table.between_separator") }}
    </span>
    <DmsDatePicker
      v-model="endValue"
      :color="pickerColor"
      :min-date="startValue || props.minDate"
      :max-date="props.maxDate"
      :disabled="props.disabled"
      class="flex-1"
    />
  </div>
</template>
