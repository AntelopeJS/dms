<script setup lang="ts">
import type { BuildPreview } from "../../../composables/block-preview/useBuildPreviews";
import MockupBuildImage from "./MockupBuildImage.vue";

defineProps<{ preview: BuildPreview }>();
</script>

<template>
  <span
    class="border-default bg-default border-thin block h-10 w-16 shrink-0 overflow-hidden rounded-sm"
    :data-dms-mockup-build-thumbnail="preview.capture ? 'image' : 'empty'"
  >
    <MockupBuildImage
      v-if="preview.capture"
      :capture="preview.capture"
      alt=""
    />
    <USkeleton
      v-else-if="preview.status === 'pending'"
      class="size-full rounded-none"
    />
    <span v-else class="text-dimmed grid size-full place-items-center">
      <UIcon name="i-ph-image" class="size-4" />
    </span>
  </span>
</template>
