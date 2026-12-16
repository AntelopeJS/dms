<script setup lang="ts">
import MockupOverviewSlot from "../components/block-preview/MockupOverviewSlot.vue";
import type { SketchScheme } from "../utils/sketch";
import type { CardRedrawOutcome } from "./useMockupCardRedraws";
import { useMockupCardCapture } from "./useMockupCardCapture";

/**
 * The redraw of one mockup's card image: the live frame of the Overview, drawing
 * the mockup's first page in `scheme` and `locale`, which uploads its image
 * and says it is settled, with the image stored or deleted. It draws
 * nothing the user sees: the list mounts it in a hidden, off-screen box.
 */
const props = defineProps<{
  /** The mockup whose first page is drawn. */
  name: string;
  /** The color scheme the page is drawn in. */
  scheme: SketchScheme;
  /** The language the page is drawn in. */
  locale: string;
}>();

const emit = defineEmits<{
  /** The redraw ended: with the image stored, or with none and the old one deleted. */
  settled: [outcome: CardRedrawOutcome];
}>();

const redraw = useMockupCardCapture({
  name: props.name,
  scheme: props.scheme,
  locale: props.locale,
  onSettled: (outcome) => emit("settled", outcome),
});
</script>

<template>
  <MockupOverviewSlot
    v-if="redraw.frame.value"
    v-bind="redraw.frame.value"
    :height="redraw.height.value"
    :is-moving="redraw.isMoving"
    is-active
    @report="redraw.report"
    @capture="redraw.capture"
    @capture-failed="redraw.captureFailed"
  />
</template>
