<script setup lang="ts">
import { computed, useId } from "vue";
import { linkHead, type MockupLinkState } from "../../../../utils/canvasLinks";
import {
  linkPath,
  type CardFrame,
  type CompositionLink,
} from "../../../../utils/designComposition";
import MockupLinkHeads from "../../MockupLinkHeads.vue";

/**
 * The composition links of the Components canvas, under the cards: a curve
 * from each part to each card made of it, drawn as every link of the
 * canvases is (`MockupLinkHeads`). While a card is selected, the links of its
 * chain light up, both ways, and the others fade; a hover lights none. Drawn
 * in the canvas's own pixels, so a pan or a zoom moves them with the cards;
 * their width stays one screen pixel.
 */
const props = defineProps<{
  frames: readonly CardFrame[];
  /** Every composition link of the canvas, part to whole. */
  links: readonly CompositionLink[];
  /** The links of the chain in focus; none while no card is. */
  lit: ReadonlySet<CompositionLink> | undefined;
}>();
const headsId = useId();

const rects = computed(
  () => new Map(props.frames.map((frame) => [frame.id, frame.rect])),
);
const paths = computed(() =>
  props.links.flatMap((link) => {
    const part = rects.value.get(link.part);
    const whole = rects.value.get(link.whole);
    if (!part || !whole) return [];
    const state: MockupLinkState = !props.lit
      ? "rest"
      : props.lit.has(link)
        ? "lit"
        : "faded";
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
    <MockupLinkHeads :id="headsId" />
    <path
      v-for="path in paths"
      :key="path.key"
      class="dms-mockup-link"
      :d="path.d"
      :marker-end="linkHead(headsId, path.state)"
      :data-state="path.state"
      :data-dms-composition-link="path.key"
    />
  </svg>
</template>
