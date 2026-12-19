<script setup lang="ts">
import type { CalendarOccurrence } from "../../composables/calendar/calendarModel";

/** The hover bubble of an event chip: its title, time, category, place and description. */
interface CalendarChipTooltipProps {
  occurrence: CalendarOccurrence;
  when: string;
  category: string;
  description: string;
}

const props = defineProps<CalendarChipTooltipProps>();
</script>

<template>
  <div class="flex max-w-72 flex-col gap-1 py-0.5 text-xs">
    <span class="text-inverted font-semibold">
      {{ props.occurrence.event.title }}
    </span>
    <span class="text-inverted/70">{{ props.when }}</span>
    <span v-if="props.category" class="text-inverted/70">
      {{ props.category }}
    </span>
    <span
      v-if="props.occurrence.event.location"
      class="flex items-center gap-1"
    >
      <UIcon name="i-ph-map-pin" class="size-3" />
      {{ props.occurrence.event.location }}
    </span>
    <span v-if="props.description" class="line-clamp-4">
      {{ props.description }}
    </span>
  </div>
</template>
