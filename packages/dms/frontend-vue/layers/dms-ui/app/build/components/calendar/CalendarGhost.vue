<script setup lang="ts">
import { computed } from "vue";
import type { CalendarPaint } from "../../composables/calendar/calendarModel";
import type { CalendarDragPreview } from "../../composables/calendar/calendarDragModel";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { calendarPaint } from "../../composables/calendar/calendarPaint";
import { lastDayOf } from "../../composables/calendar/calendarDragBasics";
import { zonedDayKey } from "../../composables/calendar/calendarTime";

/**
 * A see-through event filling the box its view places it in: where the drag
 * would put it (its colours and the new time).
 */
interface CalendarGhostProps {
  preview: CalendarDragPreview | null;
}

const props = defineProps<CalendarGhostProps>();

const ctx = useCalendarContext();
const { t } = useI18n();

const dragged = computed(() => {
  const key = props.preview?.occurrenceKey;
  return key
    ? ctx.occurrences.value.find((occurrence) => occurrence.key === key)
    : undefined;
});

const paint = computed<CalendarPaint>(() => {
  if (dragged.value) return dragged.value.paint;
  const category = ctx.categories.value.find(
    (candidate) =>
      candidate.editable !== false &&
      !ctx.hiddenCategories.value.has(candidate.id),
  );
  return calendarPaint(category?.color);
});

const title = computed(
  () => dragged.value?.event.title ?? t("dms.calendar.grid.new_event"),
);

const when = computed(() => {
  const preview = props.preview;
  if (!preview) return "";
  if (!preview.allDay) return ctx.format.timeRange(preview.start, preview.end);
  const timeZone = ctx.options.value.timeZone;
  const first = zonedDayKey(preview.start, timeZone);
  const last = lastDayOf(preview, timeZone);
  return first === last
    ? ctx.format.day(first, "medium")
    : t("dms.calendar.grid.day_range", {
        start: ctx.format.day(first, "medium"),
        end: ctx.format.day(last, "medium"),
      });
});

const style = computed(() => ({
  "--calendar-tint": paint.value.background,
  "--calendar-bar": paint.value.bar,
  "--calendar-ink": paint.value.text,
}));
</script>

<template>
  <div
    aria-hidden="true"
    class="pointer-events-none relative"
    :style="style"
    data-calendar-ghost
  >
    <div
      class="border-thick flex size-full min-w-0 flex-col overflow-hidden rounded-md border-dashed border-(--calendar-bar) bg-(--calendar-tint) px-1.5 py-0.5 text-xs leading-tight text-(--calendar-ink) shadow-md"
    >
      <span class="min-w-0 truncate font-medium">{{ title }}</span>
      <span v-if="when" class="truncate tabular-nums opacity-80">
        {{ when }}
      </span>
    </div>
  </div>
</template>
