<script setup lang="ts">
import CanvasMinimap from "../../../components/flow-canvas/CanvasMinimap.vue";
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";

/**
 * The Overview's minimap, a component of its own so that a pan or a zoom
 * redraws the minimap alone: the Overview itself draws nothing of the camera.
 */
const props = defineProps<{ overview: MockupOverview }>();
</script>

<template>
  <CanvasMinimap
    :frames="props.overview.frames.value"
    :view="props.overview.camera.value"
    :viewport="props.overview.viewport.value"
    :camera="props.overview"
  />
</template>
