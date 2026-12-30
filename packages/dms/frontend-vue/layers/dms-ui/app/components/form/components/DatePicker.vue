<script setup lang="ts" generic="R extends boolean, M extends boolean">
import { formatDate } from "#dms-core/app/utils/formatter";
import type { isObject } from "#dms-core/app/utils/type-check";
import { useUserRegionalPreferences } from "#dms-core/app/composables/user/useUserRegionalPreferences";
import type {
  CalendarProps,
  CalendarSlots,
} from "@nuxt/ui/components/Calendar.vue";
import { useForwardPropsEmits } from "reka-ui";
import type { CalendarDate } from "@internationalized/date";
import { useFormField } from "@nuxt/ui/composables/useFormField";
import { useControlError } from "../../../composables/form/useControlError";
import { toCalendarDay } from "../../../build/utils/calendarDay";
import {
  FIELD_TRIGGER_CLASS,
  FIELD_TRIGGER_INVALID_CLASS,
  FIELD_TRIGGER_UI,
} from "../../../build/utils/fieldTrigger";
import {
  type CalendarDateValue,
  type EmittedCalendarValue,
  convertCalendarModelValue,
  convertToCalendarDate,
  forwardCalendarModelValue,
  isDateRangeValue,
  toBoundDate,
} from "./calendarValue";

export interface DatePickerProps<
  R extends boolean,
  M extends boolean,
> extends Omit<CalendarProps<R, M>, "modelValue"> {
  /** Id of the trigger, the control a field label points to. */
  id?: string;
  /** Earliest day that can be picked (ISO date). */
  minDate?: string;
  /** Latest day that can be picked (ISO date). */
  maxDate?: string;
  /**
   * The field holds days with no time (`dayOnly` of `DateType`). Its cells read
   * it; the picker, which only picks days, works the same without it.
   */
  dayOnly?: boolean;
  /**
   * `error` marks the field invalid, as UFormField does for the controls it
   * wraps; any other colour tints the calendar.
   */
  color?: CalendarProps<R, M>["color"] | "error";
}

const props = defineProps<DatePickerProps<R, M>>();
const emits = defineEmits<{
  "update:modelValue": [value: EmittedCalendarValue];
  "update:placeholder": [date: CalendarDate];
  "update:startValue": [date: CalendarDate | undefined];
}>();
const slots = defineSlots<CalendarSlots>();

const { locale, t } = useI18n();
const { weekStartsOn } = useUserRegionalPreferences();

const DATE_LABEL_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "long",
  day: "2-digit",
  timeZone: "UTC",
};

const modelValue = defineModel<string | undefined | null>();

function convertModelValue(value: CalendarDateValue): CalendarDateValue {
  if (props.range && Array.isArray(value)) {
    return {
      start: convertToCalendarDate(value[0]),
      end: convertToCalendarDate(value[1]),
    };
  }
  return convertCalendarModelValue(value);
}

const {
  color: fieldColor,
  ariaAttrs,
  emitFormBlur,
  emitFormChange,
} = useFormField<DatePickerProps<R, M>>(props);
const invalid = computed(() => fieldColor.value === "error");

const RANGE_INCOMPLETE = "$dms.field_errors.range_incomplete";
const { report } = useControlError();
let isHalfPicked = false;

/** Follows a range being picked: its start alone, then both ends. */
function trackRangePick(value: Parameters<typeof forwardEmit>[1]): void {
  if (value === null || value === undefined) {
    isHalfPicked = false;
    report(undefined);
    return;
  }
  const ends: { start?: unknown; end?: unknown } = value;
  if (!ends.start) return;
  isHalfPicked = !ends.end;
  if (!isHalfPicked) report(undefined);
}

/** Ends the pick under way once the form puts another value back (Discard). */
function dropStalePick(value: CalendarDateValue): void {
  const range = convertModelValue(value);
  if (isDateRangeValue(range) && range.start && !range.end) return;
  isHalfPicked = false;
  report(undefined);
}
watch(modelValue, dropStalePick);

const isPickerOpen = ref(false);

/**
 * Whether a pick completes the field: a day, or a range's end. A multiple
 * picker stays open for the next day, a range for its end.
 */
function isPickComplete(value: Parameters<typeof forwardEmit>[1]): boolean {
  if (!value || props.multiple) return false;
  if (!props.range) return true;
  const ends: { start?: unknown; end?: unknown } = value;
  return !!ends.start && !!ends.end;
}

function onPickerToggle(open: boolean): void {
  isPickerOpen.value = open;
  if (open) return;
  if (props.range && isHalfPicked) report(RANGE_INCOMPLETE);
  emitFormBlur();
}

const convertedProps = computed(() => {
  const {
    id: _id,
    minDate: _minDate,
    maxDate: _maxDate,
    dayOnly: _dayOnly,
    color,
    ...calendarProps
  } = props;
  return {
    ...calendarProps,
    color: color === "error" ? undefined : color,
    modelValue: convertModelValue(modelValue.value),
  };
});

const minValue = computed(() => props.minValue ?? toBoundDate(props.minDate));
const maxValue = computed(() => props.maxValue ?? toBoundDate(props.maxDate));

type EmitEvent = string;
type EmitValue = Parameters<typeof isObject>[0];

const wrappedEmits = (event: EmitEvent, value: EmitValue) => {
  forwardEmit(event, value);
  if (event === "update:modelValue" && props.range) trackRangePick(value);

  if (event === "update:modelValue") emitFormChange();

  if (event === "update:modelValue" && isPickComplete(value)) {
    onPickerToggle(false);
  }
};

function forwardEmit(event: EmitEvent, value: EmitValue): void {
  if (event === "update:modelValue") {
    forwardCalendarModelValue(value, (next) =>
      emits("update:modelValue", next),
    );
    return;
  }
  const day = toCalendarDay(value);
  if (event === "update:placeholder" && day) {
    emits("update:placeholder", day);
  } else if (event === "update:startValue" && (day || value === undefined)) {
    emits("update:startValue", day);
  }
}

const forwarded = useForwardPropsEmits(convertedProps, wrappedEmits);

function formatDateLabel(
  value: Parameters<typeof formatDate>[0],
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const date = value instanceof Date ? value : String(value);
  return formatDate(date, locale.value, DATE_LABEL_FORMAT) ?? undefined;
}

const label = computed(() => {
  const raw: unknown = modelValue.value;
  const value =
    props.range && Array.isArray(raw) ? { start: raw[0], end: raw[1] } : raw;
  if (Array.isArray(value)) {
    return value.map(formatDateLabel).filter(Boolean).join(", ") || undefined;
  }
  if (isDateRangeValue(value)) {
    return (
      [formatDateLabel(value.start), formatDateLabel(value.end)]
        .filter(Boolean)
        .join(" – ") || undefined
    );
  }
  return formatDateLabel(value);
});
</script>

<template>
  <UPopover :open="isPickerOpen" @update:open="onPickerToggle">
    <UButton
      :id="props.id"
      :label="label ?? t('dms.form.select_date')"
      :title="label"
      :ui="{
        ...FIELD_TRIGGER_UI,
        label: label ? 'truncate text-highlighted' : 'truncate text-dimmed',
      }"
      v-bind="{
        disabled: props.disabled,
        'aria-invalid': invalid || undefined,
        ...ariaAttrs,
      }"
      variant="outline"
      color="neutral"
      icon="i-ph-calendar-blank"
      trailing-icon="i-ph-caret-down"
      block
      :class="[
        'justify-start',
        FIELD_TRIGGER_CLASS,
        invalid && FIELD_TRIGGER_INVALID_CLASS,
      ]"
    />

    <template #content>
      <UCalendar
        v-bind="forwarded"
        :calendar-label="t('dms.form.select_date')"
        :min-value="minValue"
        :max-value="maxValue"
        :week-starts-on="props.weekStartsOn ?? weekStartsOn"
        class="p-2.5"
      >
        <template v-for="(_, name) in slots" #[name]="slotProps" :key="name">
          <slot :name="name" v-bind="slotProps" />
        </template>
      </UCalendar>
    </template>
  </UPopover>
</template>
