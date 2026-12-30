<script setup lang="ts" generic="R extends boolean, M extends boolean">
import type {
  CalendarProps,
  CalendarSlots,
} from "@nuxt/ui/components/Calendar.vue";
import { useForwardPropsEmits } from "reka-ui";
import { useUserRegionalPreferences } from "#dms-core/app/composables/user/useUserRegionalPreferences";
import { useFormField } from "@nuxt/ui/composables/useFormField";
import { FIELD_RING_INVALID_CLASS } from "../../../build/utils/fieldTrigger";
import { toCalendarDay } from "../../../build/utils/calendarDay";
import type { isObject } from "#dms-core/app/utils/type-check";
import type { CalendarDate } from "@internationalized/date";
import {
  type EmittedCalendarValue,
  convertCalendarModelValue,
  forwardCalendarModelValue,
  toBoundDate,
} from "./calendarValue";

export interface DmsCalendarProps<
  R extends boolean,
  M extends boolean,
> extends CalendarProps<R, M> {
  /** Earliest day that can be picked (ISO date). */
  minDate?: string;
  /** Latest day that can be picked (ISO date). */
  maxDate?: string;
}

const props = defineProps<DmsCalendarProps<R, M>>();
const emits = defineEmits<{
  "update:modelValue": [value: EmittedCalendarValue];
  "update:placeholder": [date: CalendarDate];
  "update:startValue": [date: CalendarDate | undefined];
}>();
const slots = defineSlots<CalendarSlots>();

const { weekStartsOn } = useUserRegionalPreferences();

const {
  color: fieldColor,
  ariaAttrs,
  emitFormChange,
} = useFormField<DmsCalendarProps<R, M>>(props);
const invalid = computed(() => fieldColor.value === "error");

const convertedProps = computed(() => {
  const { minDate: _minDate, maxDate: _maxDate, ...calendarProps } = props;
  return {
    ...calendarProps,
    color: calendarProps.color === "error" ? undefined : calendarProps.color,
    modelValue: convertCalendarModelValue(calendarProps.modelValue),
  };
});

const minValue = computed(() => props.minValue ?? toBoundDate(props.minDate));
const maxValue = computed(() => props.maxValue ?? toBoundDate(props.maxDate));

function forwardEmit(
  event: string,
  value: Parameters<typeof isObject>[0],
): void {
  if (event === "update:modelValue") {
    forwardCalendarModelValue(value, (next) =>
      emits("update:modelValue", next),
    );
    emitFormChange();
    return;
  }
  const day = toCalendarDay(value);
  if (event === "update:placeholder" && day) {
    emits("update:placeholder", day);
  } else if (event === "update:startValue" && (day || value === undefined)) {
    emits("update:startValue", day);
  }
}

const forwarded = useForwardPropsEmits(convertedProps, forwardEmit);
</script>

<template>
  <UCalendar
    v-bind="{ ...forwarded, ...ariaAttrs }"
    :calendar-label="$t('dms.form.select_date')"
    :week-starts-on="props.weekStartsOn ?? weekStartsOn"
    :min-value="minValue"
    :max-value="maxValue"
    :class="invalid && FIELD_RING_INVALID_CLASS"
  >
    <template v-for="(_, name) in slots" #[name]="slotProps" :key="name">
      <slot :name="name" v-bind="slotProps" />
    </template>
  </UCalendar>
</template>
