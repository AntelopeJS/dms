<script setup lang="ts">
import { isString } from "#dms-core/app/utils/type-check";
import type { CalendarCategoryPick } from "../../composables/calendar/calendarModel";
import { parseDate, type DateValue } from "@internationalized/date";
import { computed, ref, watch } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import {
  addDays,
  endOfMonth,
  startOfMonth,
} from "../../composables/calendar/calendarTime";

const ctx = useCalendarContext();
const anchorDate = computed(() => parseDate(ctx.anchor.value));
const { t } = useI18n();

const MAX_MARKED_SPAN = 62;
const GRID_SPILL_DAYS = 7;

const shownMonth = ref(startOfMonth(ctx.anchor.value));
watch(ctx.anchor, (anchor) => (shownMonth.value = startOfMonth(anchor)));
const onPlaceholder = (date: { toString: () => string }) => {
  shownMonth.value = startOfMonth(date.toString());
};

const busyDays = computed(() => {
  const days = new Set<string>();
  const from = addDays(shownMonth.value, -GRID_SPILL_DAYS);
  const to = addDays(endOfMonth(shownMonth.value), GRID_SPILL_DAYS);
  for (const occurrence of ctx.occurrencesIn(from, to)) {
    let day = occurrence.startDay;
    for (
      let step = 0;
      day <= occurrence.endDay && step < MAX_MARKED_SPAN;
      step++
    ) {
      days.add(day);
      day = addDays(day, 1);
    }
  }
  return days;
});

const keyOf = (day: DateValue) => day.toString();
const isInRange = (day: DateValue) => {
  const key = keyOf(day);
  return key >= ctx.range.value.from && key <= ctx.range.value.to;
};
const emit = defineEmits<{ picked: [] }>();
const pick = (day: CalendarCategoryPick) => {
  if (!isString(day) || !day) return;
  ctx.goTo(day);
  emit("picked");
};
</script>

<template>
  <section
    :aria-label="t('dms.calendar.sidebar.mini_calendar')"
    data-calendar-mini-calendar
  >
    <DmsInputCalendar
      size="sm"
      :calendar-label="t('dms.calendar.sidebar.mini_calendar')"
      :model-value="anchorDate"
      :week-starts-on="ctx.options.value.weekStartsOn"
      :week-numbers="Boolean(ctx.options.value.raw.weekNumbers)"
      :fixed-weeks="true"
      :year-controls="false"
      @update:model-value="pick"
      @update:placeholder="onPlaceholder"
    >
      <template #day="{ day }">
        <span
          :class="[
            'relative grid size-full place-items-center rounded-md',
            isInRange(day) && 'bg-(--ui-primary)/10',
          ]"
        >
          {{ day.day }}
          <span
            v-if="busyDays.has(keyOf(day))"
            class="bg-primary rounded-pill absolute bottom-0.5 size-1"
            aria-hidden="true"
          />
        </span>
      </template>
    </DmsInputCalendar>
  </section>
</template>
