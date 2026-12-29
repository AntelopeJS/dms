<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { useCalendarYear } from "../../composables/calendar/useCalendarYear";
import {
  PLANNER_DAYS,
  type YearPlannerCell,
} from "../../composables/calendar/calendarYearLayout";
import {
  chipPaintVars,
  STATE_ICONS,
  yearCellClasses,
} from "../../composables/calendar/calendarChip";

/**
 * The year as a planner on the grid table: a row per month and a cell per
 * day, 1 to 31. A day the month lacks is an empty cell. Weekends are shaded
 * and today is outlined. A day an event covers takes the event's colour,
 * with a marker when it holds more than one, and a tentative, cancelled or
 * not yet saved event looks as it does in the other views. One day is in the
 * tab order, the arrows move among days, a click opens the event of a day or
 * goes to it, and a press starts a move or a new range. A narrow container
 * scrolls the planner sideways.
 */
const ctx = useCalendarContext();
const { t } = useI18n();

const scroller = ref<HTMLElement | null>(null);
const year = useCalendarYear(ctx, scroller);

const MONTH_WIDTH_REM = 6;
const CELL_MIN_REM = 1.5;
const DAY_NUMBERS = Array.from(
  { length: PLANNER_DAYS },
  (_, index) => index + 1,
);
const tableStyle = {
  minWidth: `${MONTH_WIDTH_REM + PLANNER_DAYS * CELL_MIN_REM}rem`,
};
const monthStyle = { width: `${MONTH_WIDTH_REM}rem` };

const CELL_BASE = "relative h-8 justify-center gap-0";

function cellClasses(cell: YearPlannerCell): (string | false)[] {
  const [first] = cell.occurrences;
  return [
    CELL_BASE,
    ...(first ? yearCellClasses(first) : []),
    !first && cell.weekend && "bg-elevated",
    cell.isToday && "outline-2 -outline-offset-2 outline-primary",
    cell.day !== null &&
      year.previewDays.value.has(cell.day) &&
      "bg-primary/20 inset-ring-2 inset-ring-primary",
  ];
}

function paintOf(cell: YearPlannerCell) {
  const [first] = cell.occurrences;
  return first ? chipPaintVars(first.paint) : undefined;
}

function onKeydown(key: KeyboardEvent, cell: YearPlannerCell): void {
  if (!year.key(key, cell)) return;
  key.preventDefault();
  key.stopPropagation();
}

let unregister: (() => void) | undefined;
onMounted(() => {
  if (!scroller.value) return;
  unregister = ctx.drag.registerSurface({
    el: scroller.value,
    resolve: year.resolve,
    scroller: scroller.value,
  });
});
onBeforeUnmount(() => unregister?.());
</script>

<template>
  <div
    ref="scroller"
    class="min-h-0 overflow-auto overscroll-contain select-none"
    data-calendar-year
  >
    <DmsGridTable
      class="table-fixed"
      :style="tableStyle"
      :aria-label="ctx.format.title.value"
    >
      <template #thead>
        <tr>
          <th scope="col" :style="monthStyle">
            <span class="sr-only">{{ t("dms.calendar.year.month") }}</span>
          </th>
          <th
            v-for="day in DAY_NUMBERS"
            :key="day"
            scope="col"
            class="px-0 py-1.5 text-center tabular-nums"
          >
            {{ day }}
          </th>
        </tr>
      </template>
      <template #tbody>
        <tr
          v-for="month in year.planner.value"
          :key="month.key"
          :data-calendar-month="month.key"
        >
          <th
            scope="row"
            class="text-highlighted sticky start-0 z-10 bg-(--ui-bg) px-2 text-xs font-medium"
          >
            {{ ctx.format.monthName(month.month) }}
          </th>
          <td
            v-for="cell in month.cells"
            :key="cell.key"
            class="border-s-thin border-(--ui-border-muted) p-0"
          >
            <DmsRowButton
              v-if="cell.day"
              :class="cellClasses(cell)"
              :style="paintOf(cell)"
              :title="year.labelOf(cell)"
              :aria-label="year.labelOf(cell)"
              :tabindex="cell.day === year.tabbableDay.value ? 0 : -1"
              :data-calendar-day="cell.day"
              :data-state="cell.occurrences[0]?.state"
              @pointerdown="year.press($event, cell)"
              @click="year.click(cell, false)"
              @dblclick="year.click(cell, true)"
              @keydown="onKeydown($event, cell)"
              @focus="year.focused(cell.day)"
            >
              <UIcon
                v-if="cell.occurrences[0]?.state"
                :name="STATE_ICONS[cell.occurrences[0].state]"
                class="size-3.5"
              />
              <span
                v-if="cell.occurrences.length > 1"
                aria-hidden="true"
                class="rounded-pill absolute end-0.5 top-0.5 size-1 bg-current"
              />
            </DmsRowButton>
            <span
              v-else
              class="bg-accented/40 block h-8 w-full"
              aria-hidden="true"
            />
          </td>
        </tr>
      </template>
    </DmsGridTable>
  </div>
</template>
