<script setup lang="ts">
import { useId } from "vue";
import { linkHead } from "../../utils/canvasLinks";
import type { ShownArrow } from "../../utils/mockupOverviewArrows";
import MockupLinkHeads from "./MockupLinkHeads.vue";

/**
 * One layer of the Overview's arrows, drawn as every link of the canvases is
 * (`MockupLinkHeads`), dotted from a parent to its sub-page. The quiet layer
 * holds the arrows at rest or faded, under the frames and their titles; the
 * lit layer holds the arrows of the page picked, over the titles.
 */
const props = defineProps<{
  arrows: readonly ShownArrow[];
  layer: "quiet" | "lit";
}>();
const headsId = useId();
</script>

<template>
  <svg
    v-if="props.arrows.length"
    class="pointer-events-none absolute top-0 left-0 overflow-visible"
    width="1"
    height="1"
    aria-hidden="true"
    data-dms-mockup-overview-arrows
    :data-layer="props.layer"
  >
    <MockupLinkHeads :id="headsId" />
    <path
      v-for="arrow in props.arrows"
      :key="`${arrow.from}:${arrow.to}`"
      :d="arrow.path"
      class="dms-mockup-link"
      :class="{ 'dms-overview-arrow-parent': arrow.kind === 'parent' }"
      :marker-end="linkHead(headsId, arrow.state)"
      :marker-start="
        arrow.isTwoWay ? linkHead(headsId, arrow.state) : undefined
      "
      :data-dms-mockup-overview-arrow="`${arrow.from}>${arrow.to}`"
      :data-kind="arrow.kind"
      :data-two-way="arrow.isTwoWay || undefined"
      :data-state="arrow.state"
    />
  </svg>
</template>

<style scoped>
.dms-overview-arrow-parent {
  stroke-dasharray: 0 calc(var(--dms-line) * 4);
}
</style>
