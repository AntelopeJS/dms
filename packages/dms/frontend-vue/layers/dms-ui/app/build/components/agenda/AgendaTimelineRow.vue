<script setup lang="ts">
import { computed } from "vue";
import type { AgendaDragPreview } from "../../composables/agenda/agendaDragModel";
import type { TimelineColumn } from "../../composables/agenda/agendaTimelineAxis";
import {
  placeSpan,
  type PlaceSpanOptions,
  type TimelineMetrics,
  type TimelinePlaced,
  type TimelineResourceRow,
  type TimelineSpan,
} from "../../composables/agenda/agendaTimelineLayout";
import AgendaEventChip from "./AgendaEventChip.vue";
import AgendaGhost from "./AgendaGhost.vue";

/**
 * The track of a resource's row: its events as bars in lanes along the
 * columns, and the ghost of the drag that would land on it. Only the row the
 * drag falls on gets the preview, so the others do not redraw while it moves.
 */
interface AgendaTimelineRowProps {
  row: TimelineResourceRow;
  columns: TimelineColumn[];
  metrics: TimelineMetrics;
  placement: PlaceSpanOptions;
  preview: AgendaDragPreview | null;
}

const props = defineProps<AgendaTimelineRowProps>();

const count = computed(() => Math.max(props.columns.length, 1));

function boxStyle(span: TimelineSpan, lane: number) {
  const { laneHeight, rowPadding } = props.metrics;
  return {
    left: `${(span.from / count.value) * 100}%`,
    width: `${((span.to - span.from) / count.value) * 100}%`,
    top: `${rowPadding + lane * laneHeight}px`,
    height: `${laneHeight}px`,
  };
}

const ghost = computed(() => {
  if (!props.preview) return null;
  const span = placeSpan(
    props.columns,
    props.preview.start,
    props.preview.end,
    props.placement,
  );
  return span ? boxStyle(span, 0) : null;
});

const stylesOf = (item: TimelinePlaced) => boxStyle(item, item.lane);
</script>

<template>
  <div class="relative min-w-0 flex-1" role="gridcell">
    <div
      v-for="item in props.row.items"
      :key="item.key"
      class="absolute p-px"
      :style="stylesOf(item)"
      data-agenda-timeline-item
    >
      <AgendaEventChip
        :occurrence="item.occurrence"
        :resource-id="props.row.resource.id"
        layout="bar"
        :continues-before="item.continuesBefore"
        :continues-after="item.continuesAfter"
      />
    </div>
    <div
      v-if="ghost"
      class="pointer-events-none absolute z-20 p-px"
      :style="{ ...ghost, top: `${props.metrics.rowPadding}px` }"
      aria-hidden="true"
    >
      <AgendaGhost :preview="props.preview" class="size-full" />
    </div>
  </div>
</template>
