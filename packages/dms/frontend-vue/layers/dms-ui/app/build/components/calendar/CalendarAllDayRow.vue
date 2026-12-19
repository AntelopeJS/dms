<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { CalendarDropTarget } from "../../composables/calendar/calendarDragModel";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import {
  layoutAllDayColumns,
  resourceRuns,
} from "../../composables/calendar/calendarTimeGridLayout";
import {
  GRID_GUTTER_WIDTH,
  gridColumnAt,
  type CalendarGridColumnModel,
} from "../../composables/calendar/calendarTimeGridParts";
import CalendarEventChip from "./CalendarEventChip.vue";
import CalendarDayBarsPreview from "./CalendarDayBarsPreview.vue";

/**
 * The all-day row above a time grid: all-day events and timed ones of a day
 * or more as bars in lanes over the day columns, over the columns of each
 * resource in a `resources` view. A drop here makes an event all-day; a click
 * or a drag on an empty day creates one.
 */
interface CalendarAllDayRowProps {
  columns: CalendarGridColumnModel[];
  template: string;
  /** The scrolling area holding the grid (its sticky gutter hides the first columns). */
  scroller: HTMLElement | null;
}

const props = defineProps<CalendarAllDayRowProps>();

const ctx = useCalendarContext();
const { t } = useI18n();

const VISIBLE_LANES = 4;
const LANE_PX = 24;

const layout = computed(() =>
  layoutAllDayColumns(
    props.columns,
    (resourceId) =>
      resourceId === undefined
        ? ctx.occurrences.value
        : (ctx.resourceOccurrences.value.get(resourceId) ?? []),
    ctx.view.value.hiddenDays,
  ),
);
const lanes = computed(() => Math.max(1, layout.value.lanes));

const previewRuns = computed(() => resourceRuns(props.columns));

const rowEl = ref<HTMLElement | null>(null);

function targetAt(x: number): CalendarDropTarget | null {
  const row = rowEl.value;
  if (!row) return null;
  if (
    props.scroller &&
    x < props.scroller.getBoundingClientRect().left + GRID_GUTTER_WIDTH
  )
    return null;
  const rect = row.getBoundingClientRect();
  const column =
    props.columns[
      gridColumnAt(props.columns.length, x - rect.left, rect.width)
    ];
  if (!column) return null;
  return {
    day: column.day.key,
    allDay: true,
    asAllDay: true,
    ...(column.resourceId !== undefined && { resourceId: column.resourceId }),
  };
}

let unregister: (() => void) | undefined;
onMounted(() => {
  if (!rowEl.value) return;
  unregister = ctx.drag.registerSurface({
    el: rowEl.value,
    resolve: (x) => targetAt(x),
    scroller: props.scroller ?? undefined,
  });
});
onBeforeUnmount(() => unregister?.());

function onPointerDown(pointer: PointerEvent): void {
  const target = targetAt(pointer.clientX);
  if (target) ctx.drag.startEmpty(pointer, target);
}

function onClick(click: MouseEvent, isDouble: boolean): void {
  const target = targetAt(click.clientX);
  if (target) ctx.clickEmpty(target, isDouble);
}
</script>

<template>
  <div
    ref="rowEl"
    class="border-b-thin relative grid border-(--ui-border)"
    :class="lanes > VISIBLE_LANES && 'overflow-y-auto'"
    :style="{
      gridTemplateColumns: props.template,
      gridTemplateRows: `repeat(${lanes}, ${LANE_PX}px)`,
      maxHeight: `${VISIBLE_LANES * LANE_PX + 8}px`,
    }"
    role="row"
    data-calendar-all-day
    @pointerdown="onPointerDown"
    @click="onClick($event, false)"
    @dblclick="onClick($event, true)"
  >
    <div
      class="text-dimmed text-3xs border-e-thin sticky start-0 z-20 flex items-center justify-end overflow-hidden border-(--ui-border) bg-(--ui-bg) pe-1.5 font-medium tracking-tight whitespace-nowrap uppercase"
      :style="{
        gridColumn: 1,
        gridRow: `1 / span ${lanes}`,
        width: `${GRID_GUTTER_WIDTH}px`,
      }"
      role="rowheader"
    >
      {{ t("dms.calendar.grid.all_day") }}
    </div>
    <div
      v-for="(column, index) in props.columns"
      :key="column.key"
      class="border-e-thin border-(--ui-border)"
      :style="{ gridColumn: index + 2, gridRow: `1 / span ${lanes}` }"
      role="gridcell"
      :aria-label="`${t('dms.calendar.grid.all_day')}, ${ctx.format.day(column.day.key, 'long')}`"
    />
    <div
      v-for="bar in layout.bars"
      :key="`${bar.occurrence.key}:${bar.first}`"
      class="relative z-10 min-w-0 px-0.5 py-0.5"
      :style="{
        gridColumn: `${bar.first + 2} / span ${bar.last - bar.first + 1}`,
        gridRow: bar.lane + 1,
      }"
    >
      <CalendarEventChip
        :occurrence="bar.occurrence"
        :resource-id="bar.resourceId"
        layout="bar"
        :continues-before="bar.continuesBefore"
        :continues-after="bar.continuesAfter"
      />
    </div>
    <CalendarDayBarsPreview
      v-for="run in previewRuns"
      :key="run.start"
      :days="run.days"
      :resource-id="run.resourceId"
      :first-grid-column="2 + run.start"
      :grid-row="1"
    />
  </div>
</template>
