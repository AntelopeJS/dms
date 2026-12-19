<script setup lang="ts">
import { computed } from "vue";
import type { CalendarDay } from "../../composables/calendar/calendarModel";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import type {
  CalendarMonthSegment,
  CalendarMonthWeekLayout,
  CalendarWeekRow,
} from "../../composables/calendar/calendarMonthLayout";
import { rovingToken } from "../../composables/calendar/calendarMonthLayout";
import {
  CALENDAR_MAX_CHIPS_PER_DAY,
  CALENDAR_MONTH_NUMBER_PX,
} from "../../composables/calendar/calendarOptions";
import CalendarEventChip from "./CalendarEventChip.vue";
import CalendarMorePopover from "./CalendarMorePopover.vue";
import CalendarDayBarsPreview from "./CalendarDayBarsPreview.vue";

/**
 * A week of the month view: its day cells (number leading to the day view,
 * days of other months dimmed, today marked),
 * its events on lanes (bars over days, a dot and a time for the others),
 * "+N more" on a crowded day, and the drag preview over its days. Each
 * chip sits in the grid cell of its first day; one chip of the month is in
 * the tab order (`entry`): the day numbers, the chips and the "+N more"
 * of the month are one roving set, the arrows move through it.
 */
interface CalendarMonthWeekProps {
  week: CalendarWeekRow;
  layout: CalendarMonthWeekLayout;
  template: string;
  showWeekNumber: boolean;
  /** The one element of the month in the tab order (see {@link rovingToken}). */
  entry: string;
  /** Pixels of a lane. */
  lanePx: number;
}

const props = defineProps<CalendarMonthWeekProps>();

const ctx = useCalendarContext();
const { t } = useI18n();

const NUMBER_ROW = `${CALENDAR_MONTH_NUMBER_PX}px`;

const limit = CALENDAR_MAX_CHIPS_PER_DAY;
const offset = computed(() => (props.showWeekNumber ? 2 : 1));
const previewDays = computed(() => props.week.days.map((day) => day.key));

const segmentsOf = computed(() =>
  props.week.days.map((_, index) =>
    props.layout.segments.filter((segment) => segment.first === index),
  ),
);

const dayLabel = (day: CalendarDay, index: number) =>
  t("dms.calendar.month.day_label", {
    day: ctx.format.day(day.key, "long"),
    count: props.layout.dayEvents[index]?.length ?? 0,
  });

const segmentStyle = (segment: CalendarMonthSegment) => ({
  gridColumn: `${segment.first + offset.value} / span ${segment.last - segment.first + 1}`,
  gridRow: segment.lane + 2,
});

const tabIndexOf = (token: string) => (props.entry === token ? 0 : -1);

function openDay(day: CalendarDay): void {
  ctx.goTo(day.key, "day");
}

function onPointerDown(pointer: PointerEvent, day: CalendarDay): void {
  ctx.drag.startEmpty(pointer, { day: day.key });
}

function onClick(day: CalendarDay, isDouble: boolean): void {
  ctx.clickEmpty({ day: day.key, allDay: true }, isDouble);
}
</script>

<template>
  <div
    class="border-b-thin grid min-h-0 border-(--ui-border)"
    :style="{
      gridTemplateColumns: props.template,
      gridTemplateRows: `${NUMBER_ROW} repeat(${limit}, ${props.lanePx}px) minmax(0, 1fr)`,
    }"
    role="row"
    data-calendar-week
  >
    <div v-if="props.showWeekNumber" class="contents" role="rowheader">
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        tabindex="-1"
        class="text-3xs border-e-thin justify-center rounded-none border-(--ui-border) pt-1.5 font-medium tabular-nums"
        :style="{ gridColumn: 1, gridRow: '1 / -1' }"
        :aria-label="
          t('dms.calendar.month.open_week', { week: props.week.week })
        "
        :label="t('dms.calendar.grid.week_short', { week: props.week.week })"
        @click="ctx.goTo(props.week.days[0]!.key, 'week')"
      />
    </div>
    <div
      v-for="(day, index) in props.week.days"
      :key="day.key"
      class="contents"
      role="gridcell"
      :aria-label="dayLabel(day, index)"
    >
      <div
        class="border-e-thin min-w-0 border-(--ui-border)"
        :class="!day.inMonth && 'bg-(--ui-bg-muted)/60'"
        :style="{ gridColumn: index + offset, gridRow: '1 / -1' }"
        :data-calendar-day="day.key"
        @pointerdown="onPointerDown($event, day)"
        @click="onClick(day, false)"
        @dblclick="onClick(day, true)"
      >
        <div
          class="flex items-center justify-end gap-1 px-1.5"
          :style="{ height: NUMBER_ROW }"
        >
          <UButton
            color="neutral"
            :variant="day.isToday ? 'solid' : 'ghost'"
            size="xs"
            class="rounded-pill size-6 shrink-0 justify-center p-0 font-semibold tabular-nums"
            :class="!day.inMonth && 'text-dimmed'"
            :label="String(day.dayOfMonth)"
            :aria-label="ctx.format.day(day.key, 'long')"
            :tabindex="tabIndexOf(rovingToken.day(day.key))"
            :data-calendar-roving="rovingToken.day(day.key)"
            @pointerdown.stop
            @click.stop="openDay(day)"
            @dblclick.stop
          />
        </div>
      </div>
      <div
        v-for="segment in segmentsOf[index]"
        :key="`${segment.occurrence.key}:${segment.first}`"
        class="relative z-10 min-w-0 px-0.5 py-px"
        :style="segmentStyle(segment)"
      >
        <CalendarEventChip
          :occurrence="segment.occurrence"
          :layout="segment.layout"
          :continues-before="segment.continuesBefore"
          :continues-after="segment.continuesAfter"
          :tabbable="props.entry === rovingToken.chip(props.week.key, segment)"
          :data-calendar-roving="rovingToken.chip(props.week.key, segment)"
        />
      </div>
      <div
        v-if="(props.layout.more[index] ?? 0) > 0"
        class="relative z-10 min-w-0 px-0.5"
        :style="{ gridColumn: index + offset, gridRow: limit + 1 }"
      >
        <CalendarMorePopover
          :tabbable="props.entry === rovingToken.more(day.key)"
          :roving="rovingToken.more(day.key)"
          :day="day"
          :occurrences="props.layout.dayEvents[index]!"
          :count="props.layout.more[index]!"
        />
      </div>
    </div>
    <div class="contents" aria-hidden="true">
      <CalendarDayBarsPreview
        :days="previewDays"
        :first-grid-column="offset"
        :grid-row="2"
        include-timed
      />
    </div>
  </div>
</template>
