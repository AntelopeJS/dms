<script setup lang="ts">
import { computed } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { CALENDAR_UPCOMING_COUNT } from "../../composables/calendar/calendarShell";
import type { CalendarOccurrence } from "../../composables/calendar/calendarModel";

const ctx = useCalendarContext();
const { t } = useI18n();

const items = computed(() =>
  ctx.upcoming.value.slice(0, CALENDAR_UPCOMING_COUNT),
);
const whenOf = (occurrence: CalendarOccurrence) => {
  const day = ctx.format.day(occurrence.startDay, "medium");
  if (occurrence.allDay) return day;
  const range = ctx.format.timeRange(occurrence.start, occurrence.end);
  return `${day} · ${range}`;
};
</script>

<template>
  <section
    :aria-label="t('dms.calendar.sidebar.upcoming')"
    class="flex flex-col gap-2"
    data-calendar-upcoming
  >
    <h3 class="text-muted text-xs font-semibold tracking-wide uppercase">
      {{ t("dms.calendar.sidebar.upcoming") }}
    </h3>
    <ul v-if="items.length" class="flex flex-col gap-1">
      <li v-for="occurrence in items" :key="occurrence.key">
        <DmsRowButton
          class="items-start gap-2 rounded-md px-1.5 py-1"
          :disabled="occurrence.details === false"
          @click="ctx.open(occurrence)"
        >
          <span
            class="rounded-pill mt-1 size-2 shrink-0"
            :style="{ backgroundColor: occurrence.paint.bar }"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1">
            <span class="text-highlighted block truncate text-sm font-medium">
              {{ occurrence.event.title }}
            </span>
            <span class="text-muted block truncate text-xs">
              {{ whenOf(occurrence) }}
            </span>
          </span>
        </DmsRowButton>
      </li>
    </ul>
    <p v-else class="text-dimmed text-xs">
      {{ t("dms.calendar.sidebar.upcoming_empty") }}
    </p>
  </section>
</template>
