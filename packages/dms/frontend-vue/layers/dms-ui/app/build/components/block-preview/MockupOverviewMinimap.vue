<script setup lang="ts">
import type { MinimapCanvas } from "../../composables/block-preview/useCanvasCamera";

/**
 * The minimap of a canvas of the mockup editor, the Overview's pages or the
 * Design system's board and cards, a component of its own so that a pan or a
 * zoom redraws the minimap alone: the canvas itself draws nothing of the
 * camera.
 */
const props = defineProps<{ canvas: MinimapCanvas }>();
</script>

<template>
  <DmsCanvasMinimap
    :frames="props.canvas.frames.value"
    :view="props.canvas.camera.value"
    :viewport="props.canvas.viewport.value"
    :camera="props.canvas"
  />
</template>
