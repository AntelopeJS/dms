<script setup lang="ts">
import type { MockupPins } from "../../composables/block-preview/useMockupPins";
import type { MockupBuiltRelation } from "../../utils/mockupBuilt";
import MockupBuiltBadge from "./MockupBuiltBadge.vue";
import MockupModeBanner from "./MockupModeBanner.vue";
import MockupPinTray from "./MockupPinTray.vue";
import MockupResolveBar from "./MockupResolveBar.vue";
import MockupSyncButton from "./MockupSyncButton.vue";

defineProps<{
  /** On a past version: nothing but the canvas stays over it. */
  isLocked: boolean;
  pins: MockupPins;
  mode: { kind: "comment" } | { kind: "place"; name: string } | undefined;
  isUnclaimed: boolean;
  isResolving: boolean;
  /** Set while the open page copies or extends a built page: Sync from build shows, with the warning when the page differs from it, loading while it syncs. */
  built?: { relation: MockupBuiltRelation; isSyncing: boolean };
}>();
const emit = defineEmits<{
  resolve: [];
  copyPrompt: [];
  sync: [];
}>();
</script>

<template>
  <template v-if="!isLocked">
    <MockupPinTray :pins="pins" class="absolute start-3 top-3 z-40" />
    <div
      v-if="mode || built"
      class="pointer-events-none absolute inset-x-0 top-3 z-40 flex flex-col items-center gap-2"
    >
      <MockupModeBanner v-if="mode" :mode="mode" />
      <div
        v-if="built"
        role="status"
        class="bg-default ring-default text-highlighted pointer-events-auto flex items-center gap-2 rounded-full p-1 text-sm shadow-md ring-1"
        data-dms-mockup-built-pill
      >
        <MockupBuiltBadge :relation="built.relation" has-label class="ps-2" />
        <MockupSyncButton
          :relation="built.relation"
          :is-syncing="built.isSyncing"
          size="xs"
          color="neutral"
          variant="soft"
          class="rounded-full"
          data-dms-mockup-sync-build
          @sync="emit('sync')"
        />
      </div>
    </div>
    <div
      class="pointer-events-none absolute inset-x-0 bottom-20 z-40 flex justify-center"
    >
      <MockupResolveBar
        class="pointer-events-auto"
        :count="pins.openCount.value"
        :is-unclaimed="isUnclaimed"
        :is-resolving="isResolving"
        @resolve="emit('resolve')"
        @copy-prompt="emit('copyPrompt')"
      />
    </div>
  </template>
</template>
