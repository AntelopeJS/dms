<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { useCalendarTimeline } from "../../composables/calendar/useCalendarTimeline";
import { positionOf } from "../../composables/calendar/calendarTimelineAxis";
import { zonedEpoch } from "../../composables/calendar/calendarTime";
import CalendarTimelineHeader from "./CalendarTimelineHeader.vue";
import CalendarTimelineName from "./CalendarTimelineName.vue";
import CalendarTimelineRow from "./CalendarTimelineRow.vue";

/**
 * A `timeline`: a row per shown resource (a group folds, keeping its count),
 * time running left to right by hour, named slot or day. The resource column
 * and the header stay in view while it scrolls both ways. Overlapping events
 * stack in lanes and the row grows. Empty time takes clicks and drags (it
 * registers a drop surface with the drag engine).
 */
const ctx = useCalendarContext();
const { t } = useI18n();

const scrollerEl = ref<HTMLElement | null>(null);
const bodyEl = ref<HTMLElement | null>(null);
const headerEl = ref<HTMLElement | null>(null);
const state = useCalendarTimeline(ctx, { scroller: scrollerEl, body: bodyEl });

const count = computed(() => Math.max(state.columns.value.length, 1));
const percent = (position: number) => `${(position / count.value) * 100}%`;

const linesStyle = computed(() => ({
  backgroundImage:
    "linear-gradient(to right, var(--ui-border) 1px, transparent 1px)",
  backgroundSize: `${100 / count.value}% 100%`,
  insetInlineStart: `${state.resourceWidth.value}px`,
}));
const dayBreakStyles = computed(() =>
  state.breaks.value.map((index) => ({
    index,
    left: percent(index),
  })),
);
const todayRuns = computed(() => {
  const runs: Array<{ from: number; to: number }> = [];
  for (const column of state.columns.value) {
    if (!ctx.range.value.days[column.dayIndex]?.isToday) continue;
    const last = runs.at(-1);
    if (last && last.to === column.index) last.to += 1;
    else runs.push({ from: column.index, to: column.index + 1 });
  }
  return runs;
});
const nowStyle = computed(() => {
  const position = state.nowPosition.value;
  return position === null ? null : { left: percent(position) };
});

const cornerLabel = computed(() => t("dms.calendar.timeline.resources"));

const previewRow = computed(() => ctx.drag.preview.value?.resourceId);
const previewOf = (id: string) =>
  previewRow.value === id ? ctx.drag.preview.value : null;

const isOnEvent = (event: Event) =>
  event.target instanceof Element &&
  event.target.closest(
    "[data-calendar-occurrence],[data-calendar-row-header]",
  ) !== null;

function onPointerDown(pointer: PointerEvent): void {
  if (isOnEvent(pointer)) return;
  const target = state.targetAt(pointer.clientX, pointer.clientY, false);
  if (target) ctx.drag.startEmpty(pointer, target);
}

function onClick(click: MouseEvent, isDouble: boolean): void {
  if (isOnEvent(click)) return;
  const target = state.targetAt(click.clientX, click.clientY, true);
  if (target) ctx.clickEmpty(target, isDouble);
}

function scrollToStart(): void {
  const scroller = scrollerEl.value;
  const columns = state.columns.value;
  if (!scroller || state.scale.value !== "hour" || !columns.length) return;
  const today = ctx.range.value.days.find((day) => day.isToday);
  const day = today?.key ?? columns[0]?.day ?? ctx.today.value;
  const epoch = zonedEpoch(
    day,
    ctx.options.value.scrollMinutes,
    ctx.options.value.timeZone,
  );
  const trackWidth = scroller.scrollWidth - state.resourceWidth.value;
  scroller.scrollLeft = Math.max(
    0,
    (positionOf(columns, epoch) / count.value) * trackWidth,
  );
}

let unregister: (() => void) | undefined;
onMounted(() => {
  const scroller = scrollerEl.value;
  if (scroller)
    unregister = ctx.drag.registerSurface({
      el: scroller,
      scroller,
      resolve: (x, y) => state.targetAt(x, y, false),
      viewport: () => {
        const box = scroller.getBoundingClientRect();
        const headerBottom =
          headerEl.value?.getBoundingClientRect().bottom ?? box.top;
        return {
          top: Math.max(box.top, headerBottom),
          left: box.left + state.resourceWidth.value,
          right: box.right,
          bottom: box.bottom,
        };
      },
    });
  scrollToStart();
});
onBeforeUnmount(() => unregister?.());
watch([() => ctx.range.value.from, () => ctx.view.value.id], () =>
  nextTick(scrollToStart),
);
</script>

<template>
  <div
    class="flex min-h-0 min-w-0 flex-1 flex-col"
    role="grid"
    :aria-label="t('dms.calendar.timeline.label')"
    data-calendar-timeline
  >
    <div
      ref="scrollerEl"
      class="relative min-h-0 flex-1 overflow-auto overscroll-contain"
    >
      <div
        class="relative min-w-full"
        :style="{
          width: `max(100%, ${state.resourceWidth.value + state.trackMinWidth.value}px)`,
        }"
      >
        <div ref="headerEl" class="sticky top-0 z-30 bg-(--ui-bg)">
          <CalendarTimelineHeader
            :scale="state.scale.value"
            :columns="state.columns.value"
            :day-cells="state.dayCells.value"
            :resource-width="state.resourceWidth.value"
            :corner-label="cornerLabel"
          />
        </div>
        <div
          ref="bodyEl"
          class="relative select-none"
          :style="{ height: `${state.bodyHeight.value}px` }"
          data-calendar-timeline-body
          @pointerdown="onPointerDown"
          @click="onClick($event, false)"
          @dblclick="onClick($event, true)"
        >
          <div
            class="pointer-events-none absolute inset-y-0 end-0"
            :style="linesStyle"
            aria-hidden="true"
          >
            <div
              v-for="run in todayRuns"
              :key="run.from"
              class="absolute inset-y-0 bg-(--ui-primary)/5"
              :style="{
                left: percent(run.from),
                width: percent(run.to - run.from),
              }"
            />
            <div
              v-for="mark in dayBreakStyles"
              :key="mark.index"
              class="absolute inset-y-0 w-px bg-(--ui-border-accented)"
              :style="{ left: mark.left }"
            />
          </div>
          <div
            v-for="row in state.rows.value"
            :key="row.key"
            class="border-b-thin absolute inset-x-0 flex border-(--ui-border)"
            :class="row.kind === 'group' && 'bg-elevated/60'"
            :style="{ top: `${row.top}px`, height: `${row.height}px` }"
            role="row"
            :data-calendar-resource="
              row.kind === 'resource' ? row.resource.id : undefined
            "
            :data-calendar-group="
              row.kind === 'group' ? row.group.id : undefined
            "
          >
            <div
              class="border-e-thin sticky start-0 z-10 shrink-0 border-(--ui-border)"
              :class="row.kind === 'group' ? 'bg-elevated' : 'bg-default'"
              :style="{ width: `${state.resourceWidth.value}px` }"
              role="rowheader"
              data-calendar-row-header
            >
              <CalendarTimelineName
                v-if="row.kind === 'group'"
                :group="row.group"
                :count="row.count"
                :folded="row.folded"
                @toggle="ctx.toggleGroup(row.group.id)"
              />
              <CalendarTimelineName v-else :resource="row.resource" />
            </div>
            <CalendarTimelineRow
              v-if="row.kind === 'resource'"
              :row="row"
              :columns="state.columns.value"
              :metrics="state.metrics"
              :placement="state.placement.value"
              :preview="previewOf(row.resource.id)"
            />
          </div>
          <div
            v-if="nowStyle"
            class="pointer-events-none absolute inset-y-0 end-0 z-10"
            :style="{ insetInlineStart: `${state.resourceWidth.value}px` }"
            aria-hidden="true"
          >
            <div
              class="bg-error absolute inset-y-0 w-0.5 -translate-x-1/2"
              :style="nowStyle"
              data-calendar-now
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
