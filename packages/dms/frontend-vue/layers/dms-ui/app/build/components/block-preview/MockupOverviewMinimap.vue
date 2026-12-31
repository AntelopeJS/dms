<script setup lang="ts">
import type { MinimapCanvas } from "../../composables/block-preview/useCanvasCamera";

/**
 * The minimap of a canvas of the mockup editor, the Overview's pages or the
 * Design system's board and cards, a component of its own so that a pan or a
 * zoom redraws the minimap alone: the canvas itself draws nothing of the
 * camera. Its box has the minimap's size while the minimap loads, so that the
 * first fit of a canvas that marks it as a cover keeps clear of it, and takes
 * the minimap's own size after, none where the minimap is hidden.
 */
const props = defineProps<{ canvas: MinimapCanvas }>();
</script>

<template>
  <div class="empty:h-35 empty:w-50">
    <DmsCanvasMinimap
      :frames="props.canvas.frames.value"
      :view="props.canvas.camera.value"
      :viewport="props.canvas.viewport.value"
      :camera="props.canvas"
    />
  </div>
</template>
