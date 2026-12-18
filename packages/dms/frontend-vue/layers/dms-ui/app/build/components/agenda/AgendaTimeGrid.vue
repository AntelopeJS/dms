<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type {
  AgendaDropTarget,
  AgendaSurfaceViewport,
} from "../../composables/agenda/agendaDragModel";
import { useAgendaContext } from "../../composables/agenda/useAgenda";
import { useAgendaTimeGrid } from "../../composables/agenda/useAgendaTimeGrid";
import { weekNumberOf } from "../../composables/agenda/agendaMonthLayout";
import { AGENDA_SNAP_MINUTES } from "../../composables/agenda/agendaOptions";
import { startOfWeek } from "../../composables/agenda/agendaTime";
import { GRID_GUTTER_WIDTH } from "../../composables/agenda/agendaTimeGridParts";
import AgendaAllDayRow from "./AgendaAllDayRow.vue";
import AgendaGridColumn from "./AgendaGridColumn.vue";
import AgendaGridHeader from "./AgendaGridHeader.vue";
import AgendaGridPreview from "./AgendaGridPreview.vue";

const ctx = useAgendaContext();
const { t } = useI18n();
const grid = useAgendaTimeGrid(ctx);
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

const scrollerEl = ref<HTMLElement | null>(null);
const bodyEl = ref<HTMLElement | null>(null);
const headerEl = ref<HTMLElement | null>(null);

function bodyViewport(scroller: HTMLElement): AgendaSurfaceViewport {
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
  if (!ctx.options.value.raw.weekNumbers || !first) return "";
  const { weekStartsOn } = ctx.options.value;
  const week = weekNumberOf(startOfWeek(first.key, weekStartsOn), weekStartsOn);
  return t("dms.agenda.grid.week_short", { week });
});
function targetAt(x: number, y: number): AgendaDropTarget | null {
  return bodyEl.value
    ? grid.resolveBody(bodyEl.value, scrollerEl.value, x, y)
    : null;
}

function clickTarget(x: number, y: number): AgendaDropTarget | null {
  const target = targetAt(x, y);
  if (!target || target.minutes === undefined) return target;
  const snap = AGENDA_SNAP_MINUTES;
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
  scroller.scrollTop = ((minutes - dayStart) / MINUTES_PER_HOUR) * hourHeight;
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
    data-agenda-time-grid
  >
    <div
      ref="scrollerEl"
      class="relative min-h-0 flex-1 overflow-auto overscroll-contain"
    >
      <div class="min-w-full" :style="{ minWidth: `${minWidth}px` }">
        <div ref="headerEl" class="sticky top-0 z-30 bg-(--ui-bg)">
          <AgendaGridHeader
            :columns="columns"
            :resource-cells="resourceCells"
            :template="template"
            :week-label="weekLabel"
          />
          <AgendaAllDayRow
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
          data-agenda-grid-body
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
              :data-agenda-slot-line="line.key"
            />
          </div>
          <AgendaGridColumn
            v-for="(layout, index) in columnLayouts"
            :key="layout.key"
            :layout="layout"
            :metrics="metrics"
            :style="{ gridColumn: index + 2, gridRow: 1 }"
          />
          <AgendaGridPreview
            :columns="columns"
            :metrics="metrics"
            :template="template"
          />
        </div>
      </div>
    </div>
  </div>
</template>
