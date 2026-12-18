<script setup lang="ts">
import { computed } from "vue";
import type {
  AgendaGridColumnLayout,
  AgendaGridItem,
  AgendaGridMetrics,
} from "../../composables/agenda/useAgendaTimeGrid";
import { useAgendaContext } from "../../composables/agenda/useAgenda";
import AgendaEventChip from "./AgendaEventChip.vue";
import AgendaNowLine from "./AgendaNowLine.vue";

/**
 * One day's column of a time grid: the events laid out side by side or
 * stacked, and the line of the current time on today's column.
 */
interface AgendaGridColumnProps {
  layout: AgendaGridColumnLayout;
  metrics: AgendaGridMetrics;
}

const props = defineProps<AgendaGridColumnProps>();

const ctx = useAgendaContext();

const GAP_PX = 2;
const RIGHT_ROOM_PX = 6;

const resource = computed(() =>
  ctx.resources.value.find((entry) => entry.id === props.layout.resourceId),
);
const label = computed(() => {
  const day = ctx.format.day(props.layout.day.key, "long");
  return resource.value ? `${ctx.text(resource.value.label)}, ${day}` : day;
});

const STACK_STEP_PX = 14;

function indentOf(item: AgendaGridItem): string {
  if (item.level === undefined || item.level === 0)
    return `${item.left * 100}%`;
  return `min(${item.level * STACK_STEP_PX}px, ${item.left * 100}%)`;
}

function itemStyle(item: AgendaGridItem) {
  const indent = indentOf(item);
  const width =
    item.level === undefined ? `${item.width * 100}%` : `(100% - ${indent})`;
  return {
    top: `${item.top}px`,
    height: `${Math.max(item.height - 1, 1)}px`,
    left: `calc(${indent} + ${GAP_PX / 2}px)`,
    width: `calc(${width} - ${RIGHT_ROOM_PX}px)`,
    zIndex: item.z + 2,
  };
}
</script>

<template>
  <div
    class="border-e-thin relative min-w-0 border-(--ui-border)"
    role="gridcell"
    :aria-label="label"
    :data-agenda-day="props.layout.day.key"
    :data-agenda-resource="props.layout.resourceId"
  >
    <div
      v-for="item in props.layout.items"
      :key="item.key"
      class="absolute"
      :style="itemStyle(item)"
    >
      <AgendaEventChip
        :occurrence="item.occurrence"
        :resource-id="props.layout.resourceId"
        layout="block"
        :height="item.height"
        :stacked="(item.level ?? 0) > 0"
        :continues-before="item.clippedStart"
        :continues-after="item.clippedEnd"
      />
    </div>
    <AgendaNowLine
      v-if="props.layout.day.isToday"
      :day-key="props.layout.day.key"
      :day-start="props.metrics.dayStart"
      :day-end="props.metrics.dayEnd"
      :hour-height="props.metrics.hourHeight"
    />
  </div>
</template>
