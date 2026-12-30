<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import {
  pixelsOf,
  type CalendarGridMetrics,
} from "../../composables/calendar/useCalendarTimeGrid";
import {
  zonedDayKey,
  zonedMinutes,
} from "../../composables/calendar/calendarTime";

/**
 * The current time across a day column of a time grid, in the calendar's
 * zone: a line and a dot on its leading edge. Drawn once mounted (the
 * server's time is not the reader's) and moved by the calendar's clock.
 */
interface CalendarNowLineProps {
  dayKey: string;
  metrics: CalendarGridMetrics;
}

const props = defineProps<CalendarNowLineProps>();

const ctx = useCalendarContext();

const isMounted = ref(false);
onMounted(() => {
  isMounted.value = true;
});

const top = computed(() => {
  if (!isMounted.value) return null;
  const timeZone = ctx.options.value.timeZone;
  const epoch = ctx.now.value;
  if (zonedDayKey(epoch, timeZone) !== props.dayKey) return null;
  const minutes = zonedMinutes(epoch, timeZone);
  if (minutes < props.metrics.dayStart || minutes > props.metrics.dayEnd)
    return null;
  return pixelsOf(minutes, props.metrics);
});
</script>

<template>
  <div
    v-if="top !== null"
    class="bg-error pointer-events-none absolute inset-x-0 z-20 h-0.5"
    :style="{ top: `${top}px` }"
    role="presentation"
    data-calendar-now
  >
    <span
      class="bg-error rounded-pill absolute start-0 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rtl:translate-x-1/2"
    />
  </div>
</template>
