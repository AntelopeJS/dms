<script setup lang="ts">
import { computed } from "vue";
import { useAgendaContext } from "../../composables/agenda/useAgenda";
import type { AgendaDay } from "../../composables/agenda/agendaModel";
import { GRID_GUTTER_WIDTH } from "../../composables/agenda/agendaTimeGridParts";

/**
 * The header row of a time grid: a cell per day (today marked; a click opens
 * the day). The corner holds the week number.
 */
interface AgendaGridHeaderProps {
  days: AgendaDay[];
  template: string;
  /** "W44" in the corner, or nothing. */
  weekLabel?: string;
}

const props = withDefaults(defineProps<AgendaGridHeaderProps>(), {
  weekLabel: "",
});

const ctx = useAgendaContext();

/** A day header opens the day, unless the view already is one day. */
const opensDay = computed(
  () => ctx.view.value.type !== "day" && props.days.length > 1,
);
</script>

<template>
  <div
    class="grid border-b border-(--ui-border)"
    :style="{ gridTemplateColumns: props.template }"
    role="row"
  >
    <div
      class="text-dimmed text-3xs sticky start-0 z-20 flex items-end justify-center border-e border-(--ui-border) bg-(--ui-bg) pb-1 font-medium"
      :style="{ width: `${GRID_GUTTER_WIDTH}px` }"
      role="columnheader"
    >
      <span v-if="props.weekLabel">{{ props.weekLabel }}</span>
    </div>
    <div
      v-for="day in props.days"
      :key="day.key"
      class="flex min-w-0 items-center justify-center border-e border-(--ui-border) px-1 py-1"
      role="columnheader"
    >
      <UButton
        v-if="opensDay"
        color="neutral"
        variant="link"
        size="xs"
        class="gap-1 p-0"
        :aria-label="ctx.format.day(day.key, 'long')"
        @click="ctx.goTo(day.key, 'day')"
      >
        <span class="text-muted">
          {{ ctx.format.day(day.key, "weekdayShort") }}
        </span>
        <span
          class="flex size-6 items-center justify-center rounded-full font-semibold tabular-nums"
          :class="day.isToday ? 'bg-primary text-inverted' : 'text-highlighted'"
        >
          {{ day.dayOfMonth }}
        </span>
      </UButton>
      <div
        v-else
        class="flex items-center gap-1 text-xs"
        :aria-label="ctx.format.day(day.key, 'long')"
      >
        <span class="text-muted">
          {{ ctx.format.day(day.key, "weekdayShort") }}
        </span>
        <span
          class="flex size-6 items-center justify-center rounded-full font-semibold tabular-nums"
          :class="day.isToday ? 'bg-primary text-inverted' : 'text-highlighted'"
        >
          {{ day.dayOfMonth }}
        </span>
      </div>
    </div>
  </div>
</template>
