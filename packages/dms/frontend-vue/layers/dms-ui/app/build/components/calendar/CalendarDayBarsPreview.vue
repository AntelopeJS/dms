<script setup lang="ts">
import { computed } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { lastDayOf } from "../../composables/calendar/calendarDragBasics";
import { DAY_MS, zonedDayKey } from "../../composables/calendar/calendarTime";
import CalendarGhost from "./CalendarGhost.vue";

/**
 * The drag preview over a row of day columns (the all-day row of a time
 * grid, a week of the month): a ghost bar over each run of columns the
 * placement covers, laid in the parent CSS grid. It alone reads the preview,
 * so the row and its chips do not redraw while the pointer moves.
 */
interface CalendarDayBarsPreviewProps {
  /** The days of the row, in order. */
  days: string[];
  /** The parent grid's column of the first day (after a gutter). */
  firstGridColumn: number;
  /** The days are the columns of this resource: only a preview drawn in it shows. */
  resourceId?: string;
  gridRow: number;
  /** Timed placements too (a month cell), not only all-day ones (the all-day row). */
  includeTimed?: boolean;
}

const props = withDefaults(defineProps<CalendarDayBarsPreviewProps>(), {
  includeTimed: false,
  resourceId: undefined,
});

const ctx = useCalendarContext();

interface PreviewRun {
  first: number;
  last: number;
}

const runs = computed<PreviewRun[]>(() => {
  const preview = ctx.drag.preview.value;
  if (!preview) return [];
  if (props.resourceId !== undefined && preview.resourceId !== props.resourceId)
    return [];
  const isDayLong = preview.allDay || preview.end - preview.start >= DAY_MS;
  if (!isDayLong && !props.includeTimed) return [];
  const timeZone = ctx.options.value.timeZone;
  const first = zonedDayKey(preview.start, timeZone);
  const last = lastDayOf(preview, timeZone);
  const found: PreviewRun[] = [];
  props.days.forEach((day, index) => {
    if (day < first || day > last) return;
    const run = found.at(-1);
    if (run && run.last === index - 1) run.last = index;
    else found.push({ first: index, last: index });
  });
  return found;
});
</script>

<template>
  <div
    v-for="run in runs"
    :key="`${run.first}-${run.last}`"
    class="pointer-events-none relative z-20 h-5 px-px"
    :style="{
      gridColumn: `${props.firstGridColumn + run.first} / span ${run.last - run.first + 1}`,
      gridRow: props.gridRow,
    }"
  >
    <CalendarGhost :preview="ctx.drag.preview.value" class="size-full" />
  </div>
</template>
