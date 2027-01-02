<script setup lang="ts">
import type { MockupPins } from "../../composables/block-preview/useMockupPins";
import MockupModeBanner from "./MockupModeBanner.vue";
import MockupPinTray from "./MockupPinTray.vue";
import MockupResolveBar from "./MockupResolveBar.vue";

defineProps<{
  /** On a past version: no chrome shows over the canvas. */
  isLocked: boolean;
  pins: MockupPins;
  /** Whether a fit of the canvas keeps clear of the tray, as the Flows canvas does. */
  isTrayCover?: boolean;
  mode: { kind: "comment" } | { kind: "place"; name: string } | undefined;
  isUnclaimed: boolean;
  isResolving: boolean;
}>();
const emit = defineEmits<{
  resolve: [];
  copyPrompt: [];
}>();
</script>

<template>
  <template v-if="!isLocked">
    <MockupPinTray
      :pins="pins"
      class="absolute start-3 top-3 z-40"
      data-dms-canvas-overlay
      :data-dms-canvas-cover="isTrayCover ? 'corner' : undefined"
    />
    <div
      v-if="mode"
      class="pointer-events-none absolute inset-x-0 top-3 z-40 flex flex-col items-center gap-2"
    >
      <MockupModeBanner v-if="mode" :mode="mode" data-dms-canvas-overlay />
    </div>
    <div
      class="pointer-events-none absolute inset-x-0 bottom-20 z-40 flex justify-center"
    >
      <MockupResolveBar
        class="pointer-events-auto"
        data-dms-canvas-overlay
        :count="pins.openCount.value"
        :is-unclaimed="isUnclaimed"
        :is-resolving="isResolving"
        @resolve="emit('resolve')"
        @copy-prompt="emit('copyPrompt')"
      />
    </div>
  </template>
</template>
