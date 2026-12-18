<script setup lang="ts">
import { computed } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import {
  GRID_GUTTER_WIDTH,
  type CalendarGridColumnModel,
  type CalendarResourceHeaderCell,
} from "../../composables/calendar/calendarTimeGridParts";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The header of a time grid: in a `resources` view a cell per resource over
 * its columns, then a cell per day column (today marked; a click opens the
 * day), left out when the view shows one day. The corner holds the week
 * number.
 */
interface CalendarGridHeaderProps {
  columns: CalendarGridColumnModel[];
  /** The resource cells of a `resources` view; none in the others. */
  resourceCells?: CalendarResourceHeaderCell[];
  template: string;
  /** "W44" in the corner, or nothing. */
  weekLabel?: string;
}

const props = withDefaults(defineProps<CalendarGridHeaderProps>(), {
  resourceCells: () => [],
  weekLabel: "",
});

const ctx = useCalendarContext();
const { processText } = useComposedText();

const hasResources = computed(() => props.resourceCells.length > 0);
const opensDay = computed(
  () => ctx.view.value.type !== "day" && ctx.range.value.days.length > 1,
);
const showsDays = computed(
  () => !hasResources.value || ctx.range.value.days.length > 1,
);
const dayRowCorner = computed(() =>
  hasResources.value ? "" : props.weekLabel,
);
</script>

<template>
  <div
    v-if="hasResources"
    class="border-b-thin grid border-(--ui-border)"
    :style="{ gridTemplateColumns: props.template }"
    role="row"
    data-calendar-resource-row
  >
    <div
      class="text-dimmed text-3xs border-e-thin sticky start-0 z-20 flex items-end justify-center border-(--ui-border) bg-(--ui-bg) pb-1 font-medium"
      :style="{ width: `${GRID_GUTTER_WIDTH}px` }"
      role="columnheader"
    >
      <span v-if="props.weekLabel">{{ props.weekLabel }}</span>
    </div>
    <div
      v-for="cell in props.resourceCells"
      :key="cell.resource.id"
      class="border-e-thin flex min-w-0 flex-col items-center justify-center border-(--ui-border) px-2 py-1.5 text-center"
      :style="{ gridColumn: `${cell.first + 2} / span ${cell.span}` }"
      role="columnheader"
      :data-calendar-resource-header="cell.resource.id"
    >
      <span class="text-highlighted max-w-full truncate text-sm font-medium">
        {{ processText(cell.resource.label) }}
      </span>
      <span
        v-if="cell.resource.description"
        class="text-dimmed max-w-full truncate text-xs"
      >
        {{ processText(cell.resource.description) }}
      </span>
    </div>
  </div>
  <div
    v-if="showsDays"
    class="border-b-thin grid border-(--ui-border)"
    :style="{ gridTemplateColumns: props.template }"
    role="row"
  >
    <div
      class="text-dimmed text-3xs border-e-thin sticky start-0 z-20 flex items-end justify-center border-(--ui-border) bg-(--ui-bg) pb-1 font-medium"
      :style="{ width: `${GRID_GUTTER_WIDTH}px` }"
      role="columnheader"
    >
      <span v-if="dayRowCorner">{{ dayRowCorner }}</span>
    </div>
    <div
      v-for="column in props.columns"
      :key="column.key"
      class="border-e-thin flex min-w-0 items-center justify-center border-(--ui-border) px-1 py-1"
      role="columnheader"
      :data-calendar-day-header="column.day.key"
    >
      <UButton
        v-if="opensDay"
        color="neutral"
        variant="link"
        size="xs"
        class="gap-1 p-0"
        :aria-label="ctx.format.day(column.day.key, 'long')"
        @click="ctx.goTo(column.day.key, 'day')"
      >
        <span class="text-muted">
          {{ ctx.format.day(column.day.key, "weekdayShort") }}
        </span>
        <span
          class="rounded-pill flex size-6 items-center justify-center font-semibold tabular-nums"
          :class="
            column.day.isToday ? 'bg-primary text-inverted' : 'text-highlighted'
          "
        >
          {{ column.day.dayOfMonth }}
        </span>
      </UButton>
      <div
        v-else
        class="flex items-center gap-1 text-xs"
        :aria-label="ctx.format.day(column.day.key, 'long')"
      >
        <span class="text-muted">
          {{ ctx.format.day(column.day.key, "weekdayShort") }}
        </span>
        <span
          class="rounded-pill flex size-6 items-center justify-center font-semibold tabular-nums"
          :class="
            column.day.isToday ? 'bg-primary text-inverted' : 'text-highlighted'
          "
        >
          {{ column.day.dayOfMonth }}
        </span>
      </div>
    </div>
  </div>
</template>
