<script setup lang="ts">
import type { InputProps } from "@nuxt/ui/components/Input.vue";
import {
  regionalDateTimeFormat,
  regionalFormatLocale,
} from "#dms-core/app/utils/regional";
import { useControlError } from "../../../composables/form/useControlError";

interface InputTimeProps extends Omit<InputProps, "modelValue" | "type"> {
  /** A duration in milliseconds; with `clock`, the time of day in milliseconds since midnight. */
  modelValue?: number | null;
  min?: number;
  max?: number;
  /**
   * Reads and shows the value as a time of day in the reader's regional time
   * format (`09:30`, `9:30 am` on a 12-hour clock), kept from 00:00 to 23:59,
   * where it reads and shows a duration by default.
   */
  clock?: boolean;
}

const props = defineProps<InputTimeProps>();
const { report } = useControlError();
const { locale } = useI18n();
const UNREADABLE_DURATION = "$dms.field_errors.invalid_duration";
const UNREADABLE_CLOCK = "$dms.field_errors.invalid_time";
const unreadable = computed(() =>
  props.clock ? UNREADABLE_CLOCK : UNREADABLE_DURATION,
);
const emits = defineEmits<{
  "update:modelValue": [value: number | null];
}>();

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const FIRST_CLOCK_MS = 0;
const LAST_CLOCK_MS = 24 * HOUR_MS - MINUTE_MS;
const NOON_HOUR = 12;
const UTC = "UTC";

const clockLocale = computed(() => regionalFormatLocale(locale.value));

const withPlainSpaces = (text: string): string => text.replace(/\s/g, " ");

const formatClock = (ms: number): string =>
  withPlainSpaces(
    regionalDateTimeFormat(clockLocale.value, {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: UTC,
    }).format(Math.min(Math.max(ms, FIRST_CLOCK_MS), LAST_CLOCK_MS)),
  );

const dayPeriods = computed(() => {
  const format = regionalDateTimeFormat(clockLocale.value, {
    hour: "numeric",
    hourCycle: "h12",
    timeZone: UTC,
  });
  const at = (hour: number) =>
    format
      .formatToParts(Date.UTC(2000, 0, 1, hour))
      .find((part) => part.type === "dayPeriod")?.value;
  return { am: at(0), pm: at(NOON_HOUR) };
});

function withoutPeriod(text: string, period: string | undefined) {
  if (!period) return undefined;
  const lower = text.toLowerCase();
  const word = withPlainSpaces(period).toLowerCase();
  if (lower.endsWith(word)) return text.slice(0, -word.length);
  return lower.startsWith(word) ? text.slice(word.length) : undefined;
}

function readClock(text: string): number | undefined {
  const { am, pm } = dayPeriods.value;
  const typed = withPlainSpaces(text).trim();
  const morning = withoutPeriod(typed, am);
  const afternoon = withoutPeriod(typed, pm);
  const twelve = morning ?? afternoon;
  if (twelve === undefined) return readTimeSpan(text);
  const span = readTimeSpan(twelve.trim());
  if (span === undefined) return undefined;
  const hour = Math.floor(span / HOUR_MS);
  if (hour < 0 || hour > NOON_HOUR) return undefined;
  const hourOfDay =
    (hour % NOON_HOUR) + (afternoon === undefined ? 0 : NOON_HOUR);
  return span + (hourOfDay - hour) * HOUR_MS;
}

const displayValue = ref("");
const isUserTyping = ref(false);

const read = (text: string) =>
  props.clock ? readClock(text) : readTimeSpan(text);

const write = (ms: number) =>
  props.clock ? formatClock(ms) : formatDuration(ms, locale.value);

const lowest = computed(() =>
  props.clock
    ? Math.max(props.min ?? FIRST_CLOCK_MS, FIRST_CLOCK_MS)
    : props.min,
);
const highest = computed(() =>
  props.clock ? Math.min(props.max ?? LAST_CLOCK_MS, LAST_CLOCK_MS) : props.max,
);

const updateDisplayValue = () => {
  if (isUserTyping.value) return;
  if (props.modelValue !== undefined && props.modelValue !== null) {
    displayValue.value = write(props.modelValue);
  } else {
    displayValue.value = "";
  }
};

let emitted = props.modelValue;

function store(value: number | null): void {
  emitted = value;
  emits("update:modelValue", value);
}

updateDisplayValue();
watch(
  () => props.modelValue,
  (value) => {
    if (value !== emitted) report(undefined);
    updateDisplayValue();
  },
);

const handleInput = (value: string | number | bigint | boolean | null) => {
  isUserTyping.value = true;
  displayValue.value = String(value ?? "");
};

const handleBlur = () => {
  isUserTyping.value = false;
  if (displayValue.value) {
    const parsed = read(displayValue.value);

    report(parsed === undefined ? unreadable.value : undefined);
    if (parsed === undefined) {
      store(null);
      return;
    }
    if (lowest.value !== undefined && parsed < lowest.value) {
      store(lowest.value);
    } else if (highest.value !== undefined && parsed > highest.value) {
      store(highest.value);
    } else {
      store(parsed);
    }
  } else {
    report(undefined);
    store(null);
  }
  updateDisplayValue();
};

const handleEnter = () => {
  if (!isUserTyping.value) return;
  if (displayValue.value && read(displayValue.value) === undefined) {
    report(unreadable.value);
    return;
  }
  handleBlur();
};

const forwardedProps = computed(() => {
  const { modelValue: _, min: __, max: ___, clock: ____, ...rest } = props;
  return rest;
});
</script>

<template>
  <UInput
    v-bind="forwardedProps"
    :model-value="displayValue"
    @update:model-value="handleInput"
    @blur="handleBlur"
    @keydown.enter="handleEnter"
  />
</template>
