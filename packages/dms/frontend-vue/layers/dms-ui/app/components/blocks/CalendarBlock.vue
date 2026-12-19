<script setup lang="ts">
import CalendarFrame from "../../build/components/calendar/CalendarFrame.vue";
import { useCalendar } from "../../build/composables/calendar/useCalendar";
import { useComponentEvent } from "#dms-core/app/composables/components/useComponentEvent";
import { useWatch } from "#dms-core/app/composables/watch/useWatch";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import type { CalendarOptions } from "../../build/composables/calendar/calendarModel";

interface CalendarBlockProps extends DefaultComponentProps, CalendarOptions {}

const props = withDefaults(defineProps<CalendarBlockProps>(), {
  weekNumbers: undefined,
  tooltips: undefined,
  create: undefined,
  toolbar: undefined,
  sidebar: undefined,
  legend: undefined,
  search: undefined,
});

useComponentEvent(props.componentId);
const { state: watchState } = useWatch(
  props.watchActions || [],
  props.componentId,
);

useCalendar(props, () => JSON.stringify(watchState.value));
</script>

<template>
  <CalendarFrame :options="props" />
</template>
