<script setup lang="ts">
import { useCalendarContext } from "../../composables/calendar/useCalendar";

/** Weekday and day-number label of a calendar header column. */
const props = defineProps<{
  day: string;
  dayOfMonth?: number;
  isToday?: boolean;
}>();

const ctx = useCalendarContext();
</script>

<template>
  <span class="text-muted">
    {{ ctx.format.day(props.day, "weekdayShort") }}
  </span>
  <span
    class="rounded-pill flex size-6 items-center justify-center font-semibold tabular-nums"
    :class="props.isToday ? 'bg-primary text-inverted' : 'text-highlighted'"
  >
    {{ props.dayOfMonth }}
  </span>
</template>
