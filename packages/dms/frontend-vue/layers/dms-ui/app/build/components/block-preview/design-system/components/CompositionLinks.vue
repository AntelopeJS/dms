<script setup lang="ts">
import { computed } from "vue";
import {
  linkPath,
  type CardFrame,
  type CompositionLink,
} from "../../../../utils/designComposition";

/**
 * The composition links of the Components canvas, under the cards: a thin
 * curve from each part to each card made of it. They stay quiet at rest. While
 * a card is hovered or selected, the links of its chain light up, both ways,
 * and the others fade. Drawn in the canvas's own pixels, so a pan or a zoom
 * moves them with the cards; their width stays one screen pixel.
 */
const props = defineProps<{
  frames: readonly CardFrame[];
  /** Every composition link of the canvas, part to whole. */
  links: readonly CompositionLink[];
  /** The links of the chain in focus; none while no card is. */
  lit: ReadonlySet<CompositionLink> | undefined;
}>();

const rects = computed(
  () => new Map(props.frames.map((frame) => [frame.id, frame.rect])),
);
const paths = computed(() =>
  props.links.flatMap((link) => {
    const part = rects.value.get(link.part);
    const whole = rects.value.get(link.whole);
    if (!part || !whole) return [];
    const state = !props.lit ? "rest" : props.lit.has(link) ? "lit" : "faded";
    return [
      { key: `${link.part}>${link.whole}`, d: linkPath(part, whole), state },
    ];
  }),
);
</script>

<template>
  <svg
    class="pointer-events-none absolute top-0 left-0 overflow-visible"
    width="1"
    height="1"
    aria-hidden="true"
    data-dms-composition-links
  >
    <path
      v-for="path in paths"
      :key="path.key"
      class="dms-composition-link"
      :d="path.d"
      :data-state="path.state"
      :data-dms-composition-link="path.key"
    />
  </svg>
</template>

<style scoped>
.dms-composition-link {
  fill: none;
  stroke: var(--ui-border-accented);
  stroke-width: var(--dms-line, 1px);
  opacity: 0.45;
  transition:
    opacity 0.2s,
    stroke 0.2s;
}

.dms-composition-link[data-state="lit"] {
  stroke: var(--ui-primary);
  stroke-width: calc(var(--dms-line, 1px) * 2);
  opacity: 1;
}

.dms-composition-link[data-state="faded"] {
  opacity: 0.1;
}
</style>
