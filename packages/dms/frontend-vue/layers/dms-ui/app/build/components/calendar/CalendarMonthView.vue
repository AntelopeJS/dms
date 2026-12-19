<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { CalendarDropTarget } from "../../composables/calendar/calendarDragModel";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import {
  layoutMonthWeek,
  monthWeeks,
  rovingToken,
} from "../../composables/calendar/calendarMonthLayout";
import {
  CALENDAR_MAX_CHIPS_PER_DAY,
  CALENDAR_MONTH_NUMBER_PX,
} from "../../composables/calendar/calendarOptions";
import CalendarMonthWeek from "./CalendarMonthWeek.vue";

const ctx = useCalendarContext();
const { t } = useI18n();

const WEEK_NUMBER_WIDTH = "2.25rem";
const LANE_PX = 22;
const ROW_PADDING_PX = 6;

const weeks = computed(() =>
  monthWeeks(ctx.range.value.days, ctx.options.value.weekStartsOn),
);
const showWeekNumber = computed(
  () => ctx.options.value.raw.time?.weekNumbers === true,
);
const dayCount = computed(() => weeks.value[0]?.days.length ?? 7);
const template = computed(() =>
  [
    showWeekNumber.value ? WEEK_NUMBER_WIDTH : "",
    `repeat(${dayCount.value}, minmax(0, 1fr))`,
  ]
    .filter(Boolean)
    .join(" "),
);
const rowMin =
  CALENDAR_MONTH_NUMBER_PX +
  CALENDAR_MAX_CHIPS_PER_DAY * LANE_PX +
  ROW_PADDING_PX;
const layouts = computed(() =>
  weeks.value.map((week) =>
    layoutMonthWeek(
      week.days,
      ctx.occurrences.value,
      CALENDAR_MAX_CHIPS_PER_DAY,
      ctx.view.value.hiddenDays,
    ),
  ),
);

const lastRoving = ref<string | null>(null);

const drawnRoving = computed(() => {
  const tokens = new Set<string>();
  layouts.value.forEach((layout, index) => {
    const week = weeks.value[index];
    if (!week) return;
    week.days.forEach((day, column) => {
      tokens.add(rovingToken.day(day.key));
      if ((layout.more[column] ?? 0) > 0) tokens.add(rovingToken.more(day.key));
    });
    for (const segment of layout.segments) {
      tokens.add(rovingToken.chip(week.key, segment));
    }
  });
  return tokens;
});

function onFocusIn(focus: FocusEvent): void {
  const token =
    focus.target instanceof Element
      ? focus.target.closest<HTMLElement>("[data-calendar-roving]")?.dataset
          .calendarRoving
      : undefined;
  if (token) lastRoving.value = token;
}

const entry = computed(() => {
  if (lastRoving.value && drawnRoving.value.has(lastRoving.value)) {
    return lastRoving.value;
  }
  const focused = ctx.focusedKey.value;
  for (const [index, layout] of layouts.value.entries()) {
    const segment = layout.segments.find(
      (piece) => piece.occurrence.key === focused,
    );
    const week = weeks.value[index];
    if (segment && week) return rovingToken.chip(week.key, segment);
  }
  return rovingToken.day(weeks.value[0]?.days[0]?.key ?? "");
});

const ROVING_STEPS = new Map<string, number>([
  ["ArrowLeft", -1],
  ["ArrowUp", -1],
  ["ArrowRight", 1],
  ["ArrowDown", 1],
]);

function onKeydown(key: KeyboardEvent): void {
  const step = ROVING_STEPS.get(key.key);
  if (!step || key.altKey || key.ctrlKey || key.metaKey || key.shiftKey) return;
  const current =
    key.target instanceof Element
      ? key.target.closest<HTMLElement>("[data-calendar-roving]")
      : null;
  const items = bodyEl.value
    ? [...bodyEl.value.querySelectorAll<HTMLElement>("[data-calendar-roving]")]
    : [];
  const next = current ? items[items.indexOf(current) + step] : undefined;
  if (!next) return;
  key.preventDefault();
  key.stopPropagation();
  next.focus();
}
const bodyEl = ref<HTMLElement | null>(null);

function targetAt(x: number, y: number): CalendarDropTarget | null {
  const rows = bodyEl.value
    ? [...bodyEl.value.querySelectorAll<HTMLElement>("[data-calendar-week]")]
    : [];
  const index = rows.findIndex((row) => {
    const rect = row.getBoundingClientRect();
    return y >= rect.top && y < rect.bottom;
  });
  const week = weeks.value[index];
  const row = rows[index];
  if (!week || !row) return null;
  const rect = row.getBoundingClientRect();
  const numberWidth = showWeekNumber.value
    ? (row.querySelector("[role=rowheader] button")?.getBoundingClientRect()
        .width ?? 0)
    : 0;
  const width = (rect.width - numberWidth) / week.days.length;
  const column = Math.min(
    week.days.length - 1,
    Math.max(0, Math.floor((x - rect.left - numberWidth) / width)),
  );
  const day = week.days[column];
  return day ? { day: day.key } : null;
}

let unregister: (() => void) | undefined;
onMounted(() => {
  if (!bodyEl.value) return;
  unregister = ctx.drag.registerSurface({
    el: bodyEl.value,
    resolve: targetAt,
    scroller: bodyEl.value,
  });
});
onBeforeUnmount(() => unregister?.());
</script>

<template>
  <div
    class="flex min-h-0 flex-1 flex-col"
    role="grid"
    :aria-label="ctx.format.title.value"
    data-calendar-month
  >
    <div
      class="border-b-thin grid border-(--ui-border)"
      :style="{ gridTemplateColumns: template }"
      role="row"
    >
      <div
        v-if="showWeekNumber"
        role="columnheader"
        :aria-label="t('dms.calendar.month.week_number')"
      />
      <div
        v-for="day in weeks[0]?.days ?? []"
        :key="day.weekday"
        class="text-muted truncate px-2 py-1.5 text-center text-xs font-medium"
        role="columnheader"
      >
        {{ ctx.format.day(day.key, "weekdayShort") }}
      </div>
    </div>
    <div
      ref="bodyEl"
      class="grid min-h-0 flex-1 overflow-y-auto overscroll-contain select-none"
      :style="{
        gridTemplateRows: `repeat(${weeks.length}, minmax(${rowMin}px, 1fr))`,
      }"
      @keydown="onKeydown"
      @focusin="onFocusIn"
    >
      <CalendarMonthWeek
        v-for="(week, index) in weeks"
        :key="week.key"
        :week="week"
        :layout="layouts[index]!"
        :template="template"
        :show-week-number="showWeekNumber"
        :entry="entry"
        :lane-px="LANE_PX"
      />
    </div>
  </div>
</template>
