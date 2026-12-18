<script setup lang="ts">
import { computed } from "vue";
import type {
  PreviewBlockRect,
  PreviewRect,
} from "../../utils/blockPreviewMessages";
import type { PageCapture } from "../../utils/mockupCaptures";

/**
 * What a frame of the Overview shows under its live drawing, or in its
 * place: the image of the page, current or out of date, or, for a page never
 * captured, a grey outline of the blocks its live frame reported, else its
 * icon at its own size on the screen.
 */
const props = defineProps<{
  capture?: PageCapture;
  /** The key the page draws from now, none until the design is read: an image of another key is out of date. */
  currentKey?: string;
  /** Where each block of the page sits, as its live frame last reported it. */
  blocks: readonly PreviewBlockRect[];
  icon?: string;
}>();

const isStale = computed(
  () =>
    props.capture !== undefined &&
    props.currentKey !== undefined &&
    props.capture.key !== props.currentKey,
);

function rectStyle(rect: PreviewRect) {
  return {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  };
}
</script>

<template>
  <div class="absolute inset-0 overflow-hidden rounded-md">
    <img
      v-if="capture"
      :src="capture.url"
      alt=""
      decoding="async"
      draggable="false"
      class="pointer-events-none absolute top-0 left-0 block w-full max-w-none select-none"
      :data-stale="isStale || undefined"
      data-dms-mockup-overview-capture
    />
    <div
      v-else
      class="bg-default absolute inset-0 grid place-items-center"
      data-dms-mockup-overview-placeholder
    >
      <div
        v-for="block in blocks"
        :key="block.path"
        class="border-default bg-muted border-thin absolute rounded-sm"
        :style="rectStyle(block.rect)"
        data-dms-mockup-overview-snapshot-block
      />
      <UIcon
        v-if="!blocks.length"
        :name="icon ?? 'i-ph-frame-corners-light'"
        class="dms-overview-icon text-dimmed size-6"
      />
    </div>
  </div>
</template>

<style scoped>
.dms-overview-icon {
  transform: scale(calc(1 / var(--dms-zoom, 1)));
}
</style>
