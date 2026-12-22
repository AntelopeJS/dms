<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useMockupBuiltText } from "../../composables/block-preview/useMockupBuiltText";
import {
  BUILT_STATUS_LOOK,
  BUILT_TIP_UI,
  type MockupPageBuild,
} from "../../utils/mockupBuilt";

/**
 * The build status of a page on its frame of the Overview: an outline around
 * the frame, and a badge on its top right corner, over the live drawing. The
 * badge keeps its size on the screen until the zoom leaves it almost half
 * the width of the frame, then shrinks with it. Its tooltip says what the build
 * does with the page; it opens on a hover of the badge, and while the frame
 * has the focus, which the badge does not take.
 */
const props = defineProps<{
  /** None on a page no build handles: nothing shows. */
  build?: MockupPageBuild;
  /** The id the frame describes itself by. */
  badgeId: string;
  /** The frame has the focus. */
  isFocused: boolean;
  /** The Overview is on screen: a tooltip left open would stay over the page opened from it. */
  isShown: boolean;
}>();

const TIP_CONTENT = {
  side: "right",
  align: "start",
  updatePositionStrategy: "always",
} as const;

const { tipOf } = useMockupBuiltText();

const isTipOpen = ref(false);
const shown = computed(
  () =>
    props.build && {
      status: props.build.status,
      look: BUILT_STATUS_LOOK[props.build.status],
      tip: tipOf(props.build),
    },
);

watch(
  () => props.isFocused,
  (isFocused) => {
    isTipOpen.value = isFocused;
  },
);
</script>

<template>
  <div
    v-if="shown"
    class="pointer-events-none absolute inset-0 z-1"
    :data-dms-mockup-build-state="shown.status"
  >
    <div
      class="dms-overview-state-outline absolute"
      :class="[shown.look.outline, { 'is-quiet': shown.status === 'matches' }]"
    />
    <div class="dms-overview-state-corner absolute top-0 right-0">
      <UTooltip
        :open="isTipOpen && isShown"
        :text="shown.tip"
        :content="TIP_CONTENT"
        :ui="BUILT_TIP_UI"
        @update:open="isTipOpen = $event"
      >
        <span
          :id="badgeId"
          class="rounded-pill pointer-events-auto absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center"
          :class="shown.look.badge"
          role="img"
          :aria-label="shown.tip"
          data-dms-mockup-build-badge
        >
          <UIcon :name="shown.look.icon" class="size-3" />
        </span>
      </UTooltip>
    </div>
  </div>
</template>

<style scoped>
.dms-overview-state-outline {
  inset: calc(var(--dms-line) * -2);
  border-width: calc(var(--dms-line) * 2);
  border-radius: calc(var(--radius-md) + var(--dms-line) * 2);
}

.dms-overview-state-outline.is-quiet {
  inset: calc(var(--dms-line) * -1);
  border-width: var(--dms-line);
}

.dms-overview-state-corner {
  transform: scale(min(calc(1 / var(--dms-zoom, 1)), 32));
  transform-origin: top right;
}
</style>
