<script setup lang="ts">
import { computed, type Component } from "vue";
import AgendaListView from "./AgendaListView.vue";
import AgendaMonthView from "./AgendaMonthView.vue";
import AgendaTimeGrid from "./AgendaTimeGrid.vue";
import AgendaTimelineView from "./AgendaTimelineView.vue";
import AgendaYearView from "./AgendaYearView.vue";
import { useAgendaContext } from "../../composables/agenda/useAgenda";
import type { AgendaViewType } from "../../../types/full-agenda.generated";

const ctx = useAgendaContext();

const VIEW_COMPONENTS: Record<AgendaViewType, Component> = {
  day: AgendaTimeGrid,
  week: AgendaTimeGrid,
  days: AgendaTimeGrid,
  month: AgendaMonthView,
  list: AgendaListView,
  resources: AgendaTimeGrid,
  timeline: AgendaTimelineView,
  year: AgendaYearView,
};

const view = computed(() => ctx.view.value);
const component = computed(() => VIEW_COMPONENTS[view.value.type]);
</script>

<template>
  <Component
    :is="component"
    :key="view.id"
    class="min-h-0 flex-1"
    :data-agenda-view="view.type"
  />
</template>
