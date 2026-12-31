<script setup lang="ts">
import { MINIMAP_SIZE } from "../../../components/flow-canvas/canvasMinimap";
import type { MinimapCanvas } from "../../composables/block-preview/useCanvasCamera";

/**
 * The minimap of a canvas of the mockup editor, the Overview's pages or the
 * Design system's board and cards, a component of its own so that a pan or a
 * zoom redraws the minimap alone: the canvas itself draws nothing of the
 * camera. Its box has the
 * minimap's size before the minimap loads, so a canvas that marks it as a
 * cover keeps the first fit clear of it.
 */
const props = defineProps<{ canvas: MinimapCanvas }>();
</script>

<template>
  <div
    :style="{
      minWidth: `${MINIMAP_SIZE.width}px`,
      minHeight: `${MINIMAP_SIZE.height}px`,
    }"
  >
    <DmsCanvasMinimap
      :frames="props.canvas.frames.value"
      :view="props.canvas.camera.value"
      :viewport="props.canvas.viewport.value"
      :camera="props.canvas"
    />
  </div>
</template>
