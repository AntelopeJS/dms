<script setup lang="ts">
import { computed, ref, useId } from "vue";
import type { PreviewBlockRect } from "../../utils/blockPreviewMessages";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupPageBuild } from "../../utils/mockupBuilt";
import type { PageCapture } from "../../utils/mockupCaptures";
import { OVERVIEW_FRAME_WIDTH } from "../../utils/mockupOverview";
import MockupOverviewFrameImage from "./MockupOverviewFrameImage.vue";
import MockupOverviewFrameState from "./MockupOverviewFrameState.vue";
import MockupOverviewFrameTitle from "./MockupOverviewFrameTitle.vue";
import MockupSyncButton from "./MockupSyncButton.vue";

/**
 * One page on the Overview: its title above its frame, and its image, which
 * its live drawing covers. A click picks the page; a double-click, or Enter
 * while the frame has the focus, opens it. A page a build handles shows its
 * build status: a badge on the top right corner, and an outline in its
 * colour. Outside of that outline, a frame hovered or picked has a ring, one
 * linked to the picked page a dashed one, and one with the keyboard's focus a
 * thicker one. Open, and Sync from build under it on a page
 * related to a built page, show in the bottom right corner while the frame is
 * picked, or hovered at a zoom that leaves them room.
 */
const props = defineProps<{
  page?: MockupPageState;
  icon?: string;
  /** The title of the page this one is a sub-page of, named first. */
  parentTitle?: string;
  /** The open comments on the page; none shows no count. */
  openComments?: number;
  /** The build status of the page; none on a page no build handles. */
  build?: MockupPageBuild;
  capture?: PageCapture;
  /** The key the page draws from now: an image of another key is out of date. */
  captureKey?: string;
  /** Where each block of the page sits, drawn as an outline until it has an image. */
  blocks: readonly PreviewBlockRect[];
  /** The Overview is on screen, not behind an open page. */
  isShown: boolean;
  isLive: boolean;
  isPicked: boolean;
  /** An arrow joins the page to the picked one. */
  isLinked: boolean;
  /** The image was drawn before a change, until it is captured again. */
  isStale: boolean;
  /** The zoom leaves room for Open on a frame that is only hovered. */
  showsOpenOnHover: boolean;
  isSyncing: boolean;
  /** This page or another is being synced. */
  isBusy: boolean;
}>();

const emit = defineEmits<{ pick: []; open: []; sync: [] }>();

const { t } = useI18n();
const badgeId = useId();
const isHovered = ref(false);
const isFocused = ref(false);
const label = computed(() =>
  t("dms.mockup.overview_open", { title: props.page?.title ?? "" }),
);

/** Draws a frame's title at its own size on the screen while the row gap holds it: one frame wide, above it. */
const labelStyle = {
  width: `calc(${OVERVIEW_FRAME_WIDTH}px / var(--dms-title-scale, 1))`,
  transform: "scale(var(--dms-title-scale, 1))",
  transformOrigin: "bottom left",
};
</script>

<template>
  <div
    class="dms-overview-frame absolute rounded-md outline-none"
    role="button"
    tabindex="0"
    :aria-label="label"
    :aria-describedby="build && badgeId"
    :data-live="isLive || undefined"
    :data-picked="isPicked || undefined"
    :data-linked="isLinked || undefined"
    @mousedown.prevent
    @click="emit('pick')"
    @dblclick="emit('open')"
    @keydown.enter.prevent="emit('open')"
    @focus="isFocused = true"
    @blur="isFocused = false"
    @pointerenter="isHovered = true"
    @pointerleave="isHovered = false"
  >
    <div class="absolute bottom-full left-0" :style="labelStyle">
      <MockupOverviewFrameTitle
        :page="page"
        :icon="icon"
        :parent-title="parentTitle"
        :open-comments="openComments"
        :is-stale="isStale"
      />
    </div>
    <MockupOverviewFrameImage
      :capture="capture"
      :current-key="captureKey"
      :blocks="blocks"
      :icon="page?.icon"
    />
    <MockupOverviewFrameState
      :build="build"
      :badge-id="badgeId"
      :is-focused="isFocused"
      :is-shown="isShown"
    />
    <div
      v-if="isPicked || (showsOpenOnHover && isHovered)"
      class="dms-overview-open-corner pointer-events-none absolute inset-0 z-20 flex items-end justify-end"
    >
      <div class="dms-overview-open flex flex-col items-end gap-1.5">
        <UButton
          size="sm"
          icon="i-ph-arrow-square-out"
          class="pointer-events-auto shadow-md"
          tabindex="-1"
          data-dms-mockup-overview-open
          @click="emit('open')"
        >
          {{ t("dms.mockup.overview_open_button") }}
        </UButton>
        <MockupSyncButton
          :relation="build?.relation"
          :is-syncing="isSyncing"
          :is-busy="isBusy"
          size="sm"
          color="neutral"
          variant="outline"
          class="bg-default pointer-events-auto shadow-md"
          tabindex="-1"
          data-dms-mockup-overview-sync
          @sync="emit('sync')"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.dms-overview-open-corner {
  padding: calc(var(--dms-line) * 12);
}

.dms-overview-open {
  transform: scale(calc(1 / var(--dms-zoom, 1)));
  transform-origin: bottom right;
}

.dms-overview-frame::before,
.dms-overview-frame::after {
  content: "";
  position: absolute;
  pointer-events: none;
  border-radius: inherit;
  border-style: solid;
}

.dms-overview-frame::before {
  inset: calc(var(--dms-line) * -1);
  border-width: var(--dms-line);
  border-color: var(--ui-border);
}

.dms-overview-frame::after {
  display: none;
}

.dms-overview-frame:hover::before,
.dms-overview-frame[data-picked]::before {
  inset: calc(var(--dms-line) * -6);
  border-width: calc(var(--dms-line) * 2);
  border-color: var(--ui-primary);
}

.dms-overview-frame[data-linked] {
  outline: calc(var(--dms-line) * 2) dashed var(--ui-primary);
  outline-offset: calc(var(--dms-line) * 4);
}

.dms-overview-frame:focus-visible::before {
  inset: calc(var(--dms-line) * -4);
  border-width: calc(var(--dms-line) * 4);
  border-color: var(--ui-bg-muted);
}

.dms-overview-frame:focus-visible::after {
  display: block;
  inset: calc(var(--dms-line) * -7);
  border-width: calc(var(--dms-line) * 3);
  border-color: var(--ui-primary);
}
</style>
