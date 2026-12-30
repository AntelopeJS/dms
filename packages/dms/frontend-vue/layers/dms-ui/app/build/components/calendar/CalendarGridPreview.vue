<script setup lang="ts">
import { computed } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { timedSegment } from "../../composables/calendar/calendarTimeGridLayout";
import {
  placementSpan,
  type CalendarGridColumnModel,
} from "../../composables/calendar/calendarTimeGridParts";
import {
  pixelsOf,
  type CalendarGridMetrics,
} from "../../composables/calendar/useCalendarTimeGrid";
import CalendarGhost from "./CalendarGhost.vue";

/**
 * Where a drag would put an event in the body of a time grid: a ghost in
 * each column the placement crosses (in the resource it is drawn in, in a
 * `resources` view), laid over the columns in the same CSS grid. It alone reads the preview, so the columns and their chips do not
 * redraw while the pointer moves.
 */
interface CalendarGridPreviewProps {
  columns: CalendarGridColumnModel[];
  metrics: CalendarGridMetrics;
  template: string;
}

const props = defineProps<CalendarGridPreviewProps>();

const ctx = useCalendarContext();

interface PreviewBox {
  column: number;
  top: number;
  height: number;
}

const boxes = computed<PreviewBox[]>(() => {
  const preview = ctx.drag.preview.value;
  if (!preview) return [];
  const span = placementSpan(preview, ctx.options.value.timeZone);
  const { dayStart, dayEnd, minMinutes } = props.metrics;
  const found: PreviewBox[] = [];
  props.columns.forEach((column, index) => {
    if (
      preview.resourceId !== undefined &&
      column.resourceId !== preview.resourceId
    )
      return;
    const segment = timedSegment(
      span,
      column.day,
      dayStart,
      dayEnd,
      minMinutes,
    );
    if (segment) {
      const top = pixelsOf(segment.top, props.metrics);
      found.push({
        column: index,
        top,
        height: pixelsOf(segment.bottom, props.metrics) - top,
      });
    }
  });
  return found;
});
</script>

<template>
  <div
    v-if="boxes.length"
    class="pointer-events-none absolute inset-0 z-30 grid"
    :style="{ gridTemplateColumns: props.template, gridTemplateRows: '100%' }"
    aria-hidden="true"
  >
    <div
      v-for="box in boxes"
      :key="box.column"
      class="relative"
      :style="{ gridColumn: box.column + 2, gridRow: 1 }"
    >
      <div
        class="absolute inset-x-0.5"
        :style="{
          top: `${box.top}px`,
          height: `${Math.max(box.height - 1, 1)}px`,
        }"
      >
        <CalendarGhost :preview="ctx.drag.preview.value" class="size-full" />
      </div>
    </div>
  </div>
</template>
