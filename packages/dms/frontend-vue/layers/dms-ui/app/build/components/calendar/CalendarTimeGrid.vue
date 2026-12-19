<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type {
  CalendarDropTarget,
  CalendarSurfaceViewport,
} from "../../composables/calendar/calendarDragModel";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { useCalendarTimeGrid } from "../../composables/calendar/useCalendarTimeGrid";
import { weekNumberOf } from "../../composables/calendar/calendarMonthLayout";
import { CALENDAR_SNAP_MINUTES } from "../../composables/calendar/calendarOptions";
import { startOfWeek } from "../../composables/calendar/calendarTime";
import { GRID_GUTTER_WIDTH } from "../../composables/calendar/calendarTimeGridParts";
import CalendarAllDayRow from "./CalendarAllDayRow.vue";
import CalendarGridColumn from "./CalendarGridColumn.vue";
import CalendarGridHeader from "./CalendarGridHeader.vue";
import CalendarGridPreview from "./CalendarGridPreview.vue";

const ctx = useCalendarContext();
const { t } = useI18n();
const grid = useCalendarTimeGrid(ctx);
const {
  metrics,
  columns,
  resourceCells,
  template,
  minWidth,
  columnLayouts,
  hours,
  slotLines,
  linesStyle,
} = grid;

const MINUTES_PER_HOUR = 60;
const HOUR_LABEL_CLEARANCE_PX = 8;

const scrollerEl = ref<HTMLElement | null>(null);
const bodyEl = ref<HTMLElement | null>(null);
const headerEl = ref<HTMLElement | null>(null);

function bodyViewport(scroller: HTMLElement): CalendarSurfaceViewport {
  const box = scroller.getBoundingClientRect();
  const headerBottom =
    headerEl.value?.getBoundingClientRect().bottom ?? box.top;
  return {
    top: Math.max(box.top, headerBottom),
    left: box.left + GRID_GUTTER_WIDTH,
    right: box.right,
    bottom: box.bottom,
  };
}

const weekLabel = computed(() => {
  const first = ctx.range.value.days[0];
  if (!ctx.options.value.raw.time?.weekNumbers || !first) return "";
  const { weekStartsOn } = ctx.options.value;
  const week = weekNumberOf(startOfWeek(first.key, weekStartsOn), weekStartsOn);
  return t("dms.calendar.grid.week_short", { week });
});
function targetAt(x: number, y: number): CalendarDropTarget | null {
  return bodyEl.value
    ? grid.resolveBody(bodyEl.value, scrollerEl.value, x, y)
    : null;
}

function clickTarget(x: number, y: number): CalendarDropTarget | null {
  const target = targetAt(x, y);
  if (!target || target.minutes === undefined) return target;
  const snap = CALENDAR_SNAP_MINUTES;
  return { ...target, minutes: Math.floor(target.minutes / snap) * snap };
}

function onPointerDown(pointer: PointerEvent): void {
  const target = targetAt(pointer.clientX, pointer.clientY);
  if (target) ctx.drag.startEmpty(pointer, target);
}

function onClick(click: MouseEvent, isDouble: boolean): void {
  const target = clickTarget(click.clientX, click.clientY);
  if (target) ctx.clickEmpty(target, isDouble);
}

function scrollToStart(): void {
  const scroller = scrollerEl.value;
  if (!scroller) return;
  const { dayStart, dayEnd, hourHeight } = metrics.value;
  const minutes = Math.min(
    Math.max(ctx.options.value.scrollMinutes, dayStart),
    dayEnd,
  );
  scroller.scrollTop = Math.max(
    0,
    ((minutes - dayStart) / MINUTES_PER_HOUR) * hourHeight -
      HOUR_LABEL_CLEARANCE_PX,
  );
}

let unregister: (() => void) | undefined;
onMounted(() => {
  scrollToStart();
  if (!bodyEl.value) return;
  const scroller = scrollerEl.value;
  unregister = ctx.drag.registerSurface({
    el: bodyEl.value,
    resolve: targetAt,
    scroller: scroller ?? undefined,
    viewport: scroller ? () => bodyViewport(scroller) : undefined,
  });
});
onBeforeUnmount(() => unregister?.());
watch(() => [metrics.value.hourHeight, metrics.value.dayStart], scrollToStart, {
  flush: "post",
});
</script>

<template>
  <div
    class="flex min-h-0 flex-1 flex-col"
    role="grid"
    :aria-label="ctx.format.title.value"
    data-calendar-time-grid
  >
    <div
      ref="scrollerEl"
      class="relative min-h-0 flex-1 overflow-auto overscroll-contain"
    >
      <div class="min-w-full" :style="{ minWidth: `${minWidth}px` }">
        <div ref="headerEl" class="sticky top-0 z-30 bg-(--ui-bg)">
          <CalendarGridHeader
            :columns="columns"
            :resource-cells="resourceCells"
            :template="template"
            :week-label="weekLabel"
          />
          <CalendarAllDayRow
            :columns="columns"
            :template="template"
            :scroller="scrollerEl"
          />
        </div>
        <div
          ref="bodyEl"
          class="relative grid select-none"
          :style="{
            gridTemplateColumns: template,
            gridTemplateRows: '100%',
            height: `${metrics.bodyHeight}px`,
          }"
          role="row"
          data-calendar-grid-body
          @pointerdown="onPointerDown"
          @click="onClick($event, false)"
          @dblclick="onClick($event, true)"
        >
          <div
            class="border-e-thin sticky start-0 z-20 border-(--ui-border) bg-(--ui-bg)"
            :style="{
              gridColumn: 1,
              gridRow: 1,
              width: `${GRID_GUTTER_WIDTH}px`,
            }"
            role="rowheader"
          >
            <span
              v-for="hour in hours"
              :key="hour.key"
              class="text-dimmed text-3xs absolute end-1.5 tabular-nums"
              :class="hour.top > 0 && '-translate-y-1/2'"
              :style="{ top: `${hour.top}px` }"
            >
              {{ hour.label }}
            </span>
          </div>
          <div
            class="pointer-events-none absolute inset-y-0 end-0 z-10"
            :style="{
              ...linesStyle,
              insetInlineStart: `${GRID_GUTTER_WIDTH}px`,
            }"
            aria-hidden="true"
          >
            <span
              v-for="line in slotLines"
              :key="line.key"
              class="border-t-thin absolute inset-x-0 border-dashed border-(--ui-border-accented)"
              :style="{ top: `${line.top}px` }"
              :data-calendar-slot-line="line.key"
            />
          </div>
          <CalendarGridColumn
            v-for="(layout, index) in columnLayouts"
            :key="layout.key"
            :layout="layout"
            :metrics="metrics"
            :style="{ gridColumn: index + 2, gridRow: 1 }"
          />
          <CalendarGridPreview
            :columns="columns"
            :metrics="metrics"
            :template="template"
          />
        </div>
      </div>
    </div>
  </div>
</template>
