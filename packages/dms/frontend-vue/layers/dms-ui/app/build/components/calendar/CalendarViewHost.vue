<script setup lang="ts">
import { computed, type Component } from "vue";
import CalendarListView from "./CalendarListView.vue";
import CalendarMonthView from "./CalendarMonthView.vue";
import CalendarTimeGrid from "./CalendarTimeGrid.vue";
import CalendarTimelineView from "./CalendarTimelineView.vue";
import CalendarYearView from "./CalendarYearView.vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import type { CalendarViewType } from "../../../types/calendar.generated";

const ctx = useCalendarContext();

const VIEW_COMPONENTS: Record<CalendarViewType, Component> = {
  day: CalendarTimeGrid,
  week: CalendarTimeGrid,
  days: CalendarTimeGrid,
  month: CalendarMonthView,
  list: CalendarListView,
  resources: CalendarTimeGrid,
  timeline: CalendarTimelineView,
  year: CalendarYearView,
};

const view = computed(() => ctx.view.value);
const component = computed(() => VIEW_COMPONENTS[view.value.type]);
</script>

<template>
  <Component
    :is="component"
    :key="view.id"
    class="min-h-0 flex-1"
    :data-calendar-view="view.type"
  />
</template>
