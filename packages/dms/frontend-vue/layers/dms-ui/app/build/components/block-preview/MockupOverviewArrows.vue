<script setup lang="ts">
import { computed, useId } from "vue";
import { linkHead } from "../../utils/canvasLinks";
import {
  ARROW_LABEL_MAX_SCALE,
  arrowPath,
  LABEL_SEPARATOR,
  type ShownArrow,
} from "../../utils/mockupOverviewArrows";
import MockupLinkHeads from "./MockupLinkHeads.vue";

/**
 * One layer of the Overview's arrows, drawn as every link of the canvases is
 * (`MockupLinkHeads`), dotted from a parent to its sub-page, each with the
 * label of the button that makes it. A label keeps its size on the screen
 * until it would reach a frame, then shrinks with the canvas. The quiet layer
 * holds the arrows at rest or faded, under the frames and their titles; the
 * lit layer holds the arrows of the page picked, over the titles.
 */
const props = defineProps<{
  arrows: readonly ShownArrow[];
  layer: "quiet" | "lit";
}>();
const headsId = useId();
const { processI18n } = useTranslation();

const labelled = computed(() =>
  props.arrows.flatMap(({ from, to, state, label }) =>
    label
      ? [
          {
            key: `${from}:${to}`,
            state,
            text: label.texts
              .map((text) => processI18n(text))
              .join(LABEL_SEPARATOR),
            style: {
              left: `${label.at.x}px`,
              top: `${label.at.y}px`,
              transform: `translate(-50%, -50%) scale(min(1 / var(--dms-zoom, 1), ${ARROW_LABEL_MAX_SCALE}))`,
            },
          },
        ]
      : [],
  ),
);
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
      :d="arrowPath(arrow.points)"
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
  <span
    v-for="label in labelled"
    :key="label.key"
    class="dms-overview-arrow-label bg-default border-default border-thin text-muted rounded-pill text-2xs pointer-events-none absolute max-w-60 truncate px-2 py-0.5 font-medium"
    :style="label.style"
    :data-state="label.state"
    :data-dms-mockup-overview-arrow-label="label.key"
    aria-hidden="true"
  >
    {{ label.text }}
  </span>
</template>

<style scoped>
.dms-overview-arrow-label {
  transition: opacity 0.2s;
}

.dms-overview-arrow-label[data-state="lit"] {
  border-color: var(--ui-primary);
  color: var(--ui-primary);
}

.dms-overview-arrow-label[data-state="faded"] {
  opacity: 0.45;
}

.dms-overview-arrow-parent {
  stroke-dasharray: 0 calc(var(--dms-line) * 4);
}
</style>
