<script setup lang="ts">
import type { MockupPanelSide } from "../../composables/block-preview/useMockupPanels";
import type { MockupPins } from "../../composables/block-preview/useMockupPins";
import MockupModeBanner from "./MockupModeBanner.vue";
import MockupPanelHandle from "./MockupPanelHandle.vue";
import MockupPinTray from "./MockupPinTray.vue";
import MockupResolveBar from "./MockupResolveBar.vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";

defineProps<{
  /** A page is on screen: the ✕ shows. */
  hasOpenPage: boolean;
  /** On a past version: only the ✕ stays over the canvas. */
  isLocked: boolean;
  pins: MockupPins;
  mode: { kind: "comment" } | { kind: "place"; name: string } | undefined;
  isUnclaimed: boolean;
  isResolving: boolean;
  /** Which sides show a handle that opens their closed panel. */
  handles: Record<MockupPanelSide, boolean>;
  /** Set while the open page differs from its built page: the badge that syncs it shows, loading while it syncs. */
  outOfSync?: { isSyncing: boolean };
}>();
const emit = defineEmits<{
  close: [];
  resolve: [];
  copyPrompt: [];
  sync: [];
  panel: [side: MockupPanelSide];
}>();

const SIDES: readonly MockupPanelSide[] = ["left", "right"];

const { t } = useI18n();
</script>

<template>
  <div v-if="hasOpenPage" class="absolute end-3 top-3 z-40">
    <MockupShortcutTip
      :label="t('dms.mockup.close_page')"
      shortcut="close_page"
    >
      <UButton
        size="xl"
        color="neutral"
        variant="outline"
        icon="i-ph-x-bold"
        class="rounded-full shadow-md"
        :aria-label="t('dms.mockup.close_page')"
        data-dms-mockup-close-page
        @click="emit('close')"
      />
    </MockupShortcutTip>
  </div>
  <template v-for="side in SIDES" :key="side">
    <MockupPanelHandle
      v-if="handles[side]"
      :side="side"
      @open="emit('panel', side)"
    />
  </template>
  <template v-if="!isLocked">
    <MockupPinTray :pins="pins" class="absolute start-3 top-3 z-40" />
    <div
      v-if="mode || outOfSync"
      class="pointer-events-none absolute inset-x-0 top-3 z-40 flex flex-col items-center gap-2"
    >
      <MockupModeBanner v-if="mode" :mode="mode" />
      <div
        v-if="outOfSync"
        role="status"
        class="bg-default ring-warning/40 text-highlighted pointer-events-auto flex items-center gap-2 rounded-full py-1 ps-3 pe-1 text-sm shadow-md ring-1"
        data-dms-mockup-out-of-sync
      >
        <UIcon
          name="i-ph-warning-circle"
          class="text-warning size-4 shrink-0"
        />
        <span>{{ t("dms.mockup.out_of_sync_badge") }}</span>
        <span aria-hidden="true" class="text-dimmed">·</span>
        <UButton
          size="xs"
          color="warning"
          variant="soft"
          icon="i-ph-arrows-clockwise"
          class="rounded-full"
          :loading="outOfSync.isSyncing"
          :disabled="outOfSync.isSyncing"
          data-dms-mockup-sync-build
          @click="emit('sync')"
        >
          {{ t("dms.mockup.resync_action") }}
        </UButton>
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
