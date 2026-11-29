<script setup lang="ts">
import { useId } from "vue";
import type { ShownArrow } from "../../utils/mockupOverviewArrows";

/**
 * One layer of the Overview's arrows. The quiet layer holds the arrows of no
 * page in focus: thin, low-contrast and dashed, or dotted from a parent to its
 * sub-page, drawn under the frames and their titles. The lit layer holds the
 * arrows of the page hovered or picked: thick and solid in the primary colour,
 * or dashed from a parent, drawn over the titles.
 */
const props = defineProps<{
  arrows: readonly ShownArrow[];
  layer: "quiet" | "lit";
}>();

const markerId = useId();
/** A head's size in widths of its line: a quiet line is thinner, so its head is drawn a little larger for it. */
const headSize = props.layer === "lit" ? 5 : 6;
</script>

<template>
  <svg
    v-if="arrows.length"
    class="dms-overview-arrows pointer-events-none absolute top-0 left-0 overflow-visible"
    width="1"
    height="1"
    aria-hidden="true"
    data-dms-mockup-overview-arrows
    :data-layer="layer"
  >
    <defs>
      <marker
        v-for="kind in ['link', 'parent']"
        :id="`${markerId}-${kind}`"
        :key="kind"
        viewBox="0 0 10 10"
        refX="8"
        refY="5"
        :markerWidth="headSize"
        :markerHeight="headSize"
        orient="auto-start-reverse"
      >
        <path
          d="M 0 0 L 10 5 L 0 10 z"
          :class="`dms-overview-arrowhead-${kind}`"
        />
      </marker>
    </defs>
    <path
      v-for="arrow in arrows"
      :key="`${arrow.from}:${arrow.to}`"
      :d="arrow.path"
      :class="`dms-overview-arrow dms-overview-arrow-${arrow.kind}`"
      :marker-end="`url(#${markerId}-${arrow.kind})`"
      :marker-start="
        arrow.isTwoWay ? `url(#${markerId}-${arrow.kind})` : undefined
      "
      :data-dms-mockup-overview-arrow="`${arrow.from}>${arrow.to}`"
      :data-kind="arrow.kind"
      :data-two-way="arrow.isTwoWay || undefined"
      :data-emphasis="arrow.emphasis"
    />
  </svg>
</template>

<style scoped>
.dms-overview-arrow {
  fill: none;
  stroke: var(--ui-border-accented);
  stroke-width: calc(var(--dms-line) * 1.5);
  stroke-linecap: round;
}

.dms-overview-arrow-link {
  stroke-dasharray: calc(var(--dms-line) * 6) calc(var(--dms-line) * 5);
}

.dms-overview-arrow-parent {
  stroke-dasharray: 0 calc(var(--dms-line) * 4);
}

.dms-overview-arrow[data-emphasis="dimmed"] {
  opacity: 0.5;
}

.dms-overview-arrowhead-link,
.dms-overview-arrowhead-parent {
  fill: var(--ui-border-accented);
}

[data-layer="lit"] .dms-overview-arrow {
  stroke: var(--ui-primary);
  stroke-width: calc(var(--dms-line) * 3);
}

[data-layer="lit"] .dms-overview-arrow-link {
  stroke-dasharray: none;
}

[data-layer="lit"] .dms-overview-arrow-parent {
  stroke-width: calc(var(--dms-line) * 2);
  stroke-dasharray: calc(var(--dms-line) * 10) calc(var(--dms-line) * 6);
}

[data-layer="lit"] .dms-overview-arrowhead-link,
[data-layer="lit"] .dms-overview-arrowhead-parent {
  fill: var(--ui-primary);
}
</style>
