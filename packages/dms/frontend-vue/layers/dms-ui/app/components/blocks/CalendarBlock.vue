<script setup lang="ts">
import CalendarFrame from "../../build/components/calendar/CalendarFrame.vue";
import { useCalendar } from "../../build/composables/calendar/useCalendar";
import { useWatchSource } from "../../build/composables/blocks/useWatchSource";
import { useComponentEvent } from "#dms-core/app/composables/components/useComponentEvent";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import type { CalendarOptions } from "../../build/composables/calendar/calendarModel";

interface CalendarBlockProps extends DefaultComponentProps, CalendarOptions {}

const props = withDefaults(defineProps<CalendarBlockProps>(), {
  toolbar: undefined,
  sidebar: undefined,
  search: undefined,
});

useComponentEvent(props.componentId);
useCalendar(props, useWatchSource(props));
</script>

<template>
  <CalendarFrame :options="props" />
</template>
