<script setup lang="ts">
import { computed, ref } from "vue";
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import type {
  MockupCategory,
  MockupModule,
  MockupPageState,
  MockupSettings,
} from "../../utils/mockup";
import type { MockupSidebarExtras } from "../../utils/mockupFrame";
import { OVERVIEW_MIN_HEIGHT } from "../../utils/mockupOverview";
import type { MockupPicture } from "../../utils/mockupPageStates";
import MockupOverviewSlot from "./MockupOverviewSlot.vue";

/**
 * The hidden frames that draw the pictures `pictures` lack, two at a time,
 * and keep them with the Overview's own: a page's state on the Overview, or a
 * step of a flow.
 */
const props = defineProps<{
  overview: MockupOverview;
  pictures: readonly MockupPicture[];
  pages: readonly MockupPageState[];
  categories: readonly MockupCategory[];
  modules: readonly MockupModule[];
  settings?: MockupSettings;
  navigationTitle: string;
  name: string;
  tenant?: string;
  sidebars: ReadonlyMap<string, MockupSidebarExtras>;
  variables: PreviewVariables;
}>();

/** How many hidden frames draw the missing pictures at once. */
const DRAWING_FRAMES = 2;

const drawn = computed(() =>
  props.pictures
    .filter(({ page }) => {
      const key = props.overview.captureKeys.value.get(page.id);
      return key !== undefined && props.overview.needsCapture(page.id, key);
    })
    .slice(0, DRAWING_FRAMES),
);

function heightOf({ page, host }: MockupPicture): number {
  return Math.max(
    props.overview.heightOf(page.id) ?? props.overview.heightOf(host) ?? 0,
    OVERVIEW_MIN_HEIGHT,
  );
}

/** The camera of the hidden frames, which never moves: one object, since the frames read its ref. */
const camera = { isMoving: ref(false) };
</script>

<template>
  <div
    v-if="drawn.length > 0"
    class="pointer-events-none invisible fixed top-0 left-0 -z-10 size-0 overflow-hidden"
    aria-hidden="true"
    inert
    data-dms-mockup-picture-frames
  >
    <div
      v-for="picture in drawn"
      :key="picture.page.id"
      :data-dms-mockup-overview-slot="picture.page.id"
    >
      <MockupOverviewSlot
        :page="picture.page"
        :pages="pages"
        :categories="categories"
        :modules="modules"
        :settings="settings"
        :title="navigationTitle"
        :mockup="name"
        :tenant="tenant"
        :sidebar="sidebars.get(picture.host) ?? {}"
        :height="heightOf(picture)"
        :drawing="overview.drawingOf(picture.page.id, false)"
        :is-moving="camera.isMoving"
        :variables="variables"
        is-active
        @report="overview.report"
        @capture="overview.capture"
        @capture-failed="overview.captureFailed"
      />
    </div>
  </div>
</template>
