<script setup lang="ts">
import { computed } from "vue";
import type { CalendarTimelineScale } from "../../../types/calendar.generated";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import type {
  TimelineColumn,
  TimelineDayCell,
} from "../../composables/calendar/calendarTimelineAxis";

/**
 * The header of a timeline, sticky on top: a cell per day over its hours or
 * slots (today marked; a click opens the day), then the label of each column.
 * A timeline by day has the one level. The corner names the resource column.
 */
interface CalendarTimelineHeaderProps {
  scale: CalendarTimelineScale;
  columns: TimelineColumn[];
  dayCells: TimelineDayCell[];
  resourceWidth: number;
  cornerLabel: string;
}

const props = defineProps<CalendarTimelineHeaderProps>();

const ctx = useCalendarContext();

const template = computed(
  () => `repeat(${Math.max(props.columns.length, 1)}, minmax(0, 1fr))`,
);
const dayOf = (index: number) => ctx.range.value.days[index];
const showsDayLevel = computed(() => props.scale !== "day");
const todayOf = (index: number) => dayOf(index)?.isToday ?? false;
</script>

<template>
  <div
    class="border-b-thin flex border-(--ui-border)"
    role="row"
    data-calendar-timeline-header
  >
    <div
      class="text-dimmed border-e-thin sticky start-0 z-40 flex shrink-0 items-end border-(--ui-border) bg-(--ui-bg) px-2 pb-1 text-xs font-medium"
      :style="{ width: `${props.resourceWidth}px` }"
      role="columnheader"
    >
      {{ props.cornerLabel }}
    </div>
    <div class="min-w-0 flex-1">
      <div
        v-if="showsDayLevel"
        class="border-b-thin grid border-(--ui-border)"
        :style="{ gridTemplateColumns: template }"
      >
        <div
          v-for="cell in props.dayCells"
          :key="cell.day"
          class="border-e-thin flex min-w-0 items-center justify-center border-(--ui-border) px-1 py-1"
          :style="{ gridColumn: `${cell.first + 1} / span ${cell.count}` }"
          role="columnheader"
          :data-calendar-day-header="cell.day"
        >
          <UButton
            color="neutral"
            variant="link"
            size="xs"
            class="gap-1 p-0"
            :aria-label="ctx.format.day(cell.day, 'long')"
            @click="ctx.goTo(cell.day, 'day')"
          >
            <span class="text-muted">
              {{ ctx.format.day(cell.day, "weekdayShort") }}
            </span>
            <span
              class="rounded-pill flex size-6 items-center justify-center font-semibold tabular-nums"
              :class="
                todayOf(cell.dayIndex)
                  ? 'bg-primary text-inverted'
                  : 'text-highlighted'
              "
            >
              {{ dayOf(cell.dayIndex)?.dayOfMonth }}
            </span>
          </UButton>
        </div>
      </div>
      <div class="grid" :style="{ gridTemplateColumns: template }">
        <div
          v-for="column in props.columns"
          :key="column.index"
          class="text-muted border-e-thin flex min-w-0 items-center justify-center truncate border-(--ui-border) px-1 py-1.5 text-xs tabular-nums"
          :class="todayOf(column.dayIndex) && 'text-highlighted font-semibold'"
          role="columnheader"
          :data-calendar-column-header="column.index"
        >
          {{ column.label }}
        </div>
      </div>
    </div>
  </div>
</template>
