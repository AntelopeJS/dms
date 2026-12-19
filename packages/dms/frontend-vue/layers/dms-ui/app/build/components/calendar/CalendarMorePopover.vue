<script setup lang="ts">
import { computed, ref } from "vue";
import type {
  CalendarDay,
  CalendarOccurrence,
} from "../../composables/calendar/calendarModel";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import CalendarEventChip from "./CalendarEventChip.vue";

/**
 * The "+N more" of a crowded month day: a button opening every event of the
 * day in a popover (each one opens, moves and copies as on the grid), with
 * the day's name leading to its day view.
 */
interface CalendarMorePopoverProps {
  day: CalendarDay;
  /** Every event of the day, in drawing order. */
  occurrences: CalendarOccurrence[];
  /** How many of them the cell does not draw. */
  count: number;
  /** In the tab order (the month grid has one roving tab stop). */
  tabbable?: boolean;
  /** Its name in the month's roving set. */
  roving?: string;
}

const props = withDefaults(defineProps<CalendarMorePopoverProps>(), {
  tabbable: true,
  roving: "",
});

const ctx = useCalendarContext();
const { t } = useI18n();

const isOpen = ref(false);
const dayLabel = computed(() => ctx.format.day(props.day.key, "long"));

const layoutOf = (occurrence: CalendarOccurrence) =>
  occurrence.allDay || occurrence.startDay !== occurrence.endDay
    ? "bar"
    : "dot";

function openDay(): void {
  isOpen.value = false;
  ctx.goTo(props.day.key, "day");
}
</script>

<template>
  <UPopover
    v-model:open="isOpen"
    :content="{ side: 'bottom', align: 'start', sideOffset: 4 }"
  >
    <UButton
      color="neutral"
      variant="ghost"
      size="xs"
      class="w-full justify-start truncate px-1.5 py-0 font-medium"
      :label="t('dms.calendar.month.more', { count: props.count })"
      :tabindex="props.tabbable ? 0 : -1"
      :data-calendar-roving="props.roving"
      :aria-label="
        t(
          'dms.calendar.month.more_label',
          { count: props.count, day: dayLabel },
          props.count,
        )
      "
      @pointerdown.stop
      @click.stop
    />
    <template #content>
      <div
        class="flex w-64 flex-col gap-1 p-2"
        role="dialog"
        :aria-label="dayLabel"
      >
        <UButton
          color="neutral"
          variant="link"
          size="sm"
          class="mb-1 self-start p-0 font-semibold"
          :label="dayLabel"
          @click="openDay"
        />
        <ul class="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
          <li
            v-for="occurrence in props.occurrences"
            :key="occurrence.key"
            class="h-6"
          >
            <CalendarEventChip
              :occurrence="occurrence"
              :layout="layoutOf(occurrence)"
              :continues-before="occurrence.startDay < props.day.key"
              :continues-after="occurrence.endDay > props.day.key"
            />
          </li>
        </ul>
      </div>
    </template>
  </UPopover>
</template>
