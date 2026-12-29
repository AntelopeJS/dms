<script setup lang="ts" generic="R extends boolean, M extends boolean">
import { formatDate } from "#dms-core/app/utils/formatter";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import { useUserRegionalPreferences } from "#dms-core/app/composables/user/useUserRegionalPreferences";
import type {
  CalendarProps,
  CalendarSlots,
} from "@nuxt/ui/components/Calendar.vue";
import { useForwardPropsEmits } from "reka-ui";
import {
  parseDate,
  fromDate,
  toCalendarDate,
  type CalendarDate,
} from "@internationalized/date";
import { reactivePick } from "@vueuse/core";
import { useFormField } from "@nuxt/ui/composables/useFormField";
import { useControlError } from "../../../composables/form/useControlError";
import { toCalendarDay } from "../../../build/utils/calendarDay";
import {
  FIELD_TRIGGER_CLASS,
  FIELD_TRIGGER_INVALID_CLASS,
  FIELD_TRIGGER_UI,
} from "../../../build/utils/fieldTrigger";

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

interface StrictDateRange {
  start: CalendarDate | undefined;
  end: CalendarDate | undefined;
}

interface StringDateRange {
  start: string | undefined;
  end: string | undefined;
}

interface NativeDateRange {
  start: Date | undefined;
  end: Date | undefined;
}

type DateValue =
  | CalendarDate
  | StrictDateRange
  | string
  | (string | Date | CalendarDate)[]
  | null
  | undefined;

const props = defineProps<DatePickerProps<R, M>>();
const emits = defineEmits<{
  "update:modelValue": [
    value:
      | string
      | { start: string | undefined; end: string | undefined }
      | string[]
      | null
      | undefined,
  ];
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

function convertIsoStringToCalendarDate(value: string): CalendarDate {
  const [date = value] = value.split("T");
  return parseDate(date);
}

function convertToCalendarDate(
  value: string | Date | CalendarDate,
): CalendarDate;
function convertToCalendarDate(
  value: string | Date | CalendarDate | undefined,
): CalendarDate | undefined;
function convertToCalendarDate(
  value: string | Date | CalendarDate | undefined,
): CalendarDate | undefined {
  if (isString(value)) {
    return convertIsoStringToCalendarDate(value);
  }
  if (value instanceof Date) {
    return toCalendarDate(fromDate(value, "UTC"));
  }
  return value;
}

function convertDateRangeValue(
  rangeValue: StringDateRange | StrictDateRange | NativeDateRange,
): StrictDateRange {
  return {
    start: convertToCalendarDate(rangeValue.start),
    end: convertToCalendarDate(rangeValue.end),
  };
}

function isDateRangeValue(
  value: Parameters<typeof isObject>[0],
): value is StringDateRange | StrictDateRange | NativeDateRange {
  return (
    isObject(value) && value !== null && "start" in value && "end" in value
  );
}

function convertModelValue(value: DateValue): DateValue {
  if (props.range && Array.isArray(value)) {
    const rangeValue = { start: value[0], end: value[1] };
    return {
      start: convertToCalendarDate(rangeValue.start),
      end: convertToCalendarDate(rangeValue.end),
    };
  }
  if (isString(value)) {
    return convertIsoStringToCalendarDate(value);
  }
  if (isDateRangeValue(value)) {
    return convertDateRangeValue(value);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => convertToCalendarDate(entry));
  }
  return value;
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
function dropStalePick(value: DateValue): void {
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

function toBoundDate(value: string | undefined): CalendarDate | undefined {
  return value ? convertIsoStringToCalendarDate(value) : undefined;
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

function forwardModelValue(value: EmitValue): void {
  if (value === null || value === undefined || isString(value)) {
    emits("update:modelValue", value);
  } else if (Array.isArray(value)) {
    const isoStrings = value.map((date) => date.toString());
    emits("update:modelValue", isoStrings);
  } else if (
    isObject(value) &&
    "year" in value &&
    "month" in value &&
    "day" in value
  ) {
    const isoString = value.toString();
    emits("update:modelValue", isoString);
  } else if (isObject(value) && "start" in value && "end" in value) {
    const startIso = value.start?.toString();
    const endIso = value.end?.toString();
    emits("update:modelValue", { start: startIso, end: endIso });
  }
}

function forwardEmit(event: EmitEvent, value: EmitValue): void {
  if (event === "update:modelValue") {
    forwardModelValue(value);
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
const buttonProps = reactivePick(props, "disabled");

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
  const value: unknown = modelValue.value;
  if (props.range && Array.isArray(value)) {
    return (
      [formatDateLabel(value[0]), formatDateLabel(value[1])]
        .filter(Boolean)
        .join(" – ") || undefined
    );
  }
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
        ...buttonProps,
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
