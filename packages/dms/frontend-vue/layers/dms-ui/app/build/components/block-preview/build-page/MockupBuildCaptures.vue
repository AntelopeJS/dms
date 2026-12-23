<script setup lang="ts">
import { ref } from "vue";
import type { BuildPreviews } from "../../../composables/block-preview/useBuildPreviews";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import type { MockupSidebarExtras } from "../../../utils/mockupFrame";
import MockupOverviewSlot from "../MockupOverviewSlot.vue";

/** The hidden frames that draw the images the build page lacks. */
const props = defineProps<{
  workbench: MockupWorkbench;
  previews: BuildPreviews;
}>();

const {
  name,
  title,
  tenant,
  sidebars,
  pages,
  categories,
  modules,
  settings,
  previewVariables,
} = props.workbench;
/** The sidebar of the app's page, which its image leaves out: one object, since a frame draws its page again on a new one. */
const NO_EXTRAS: MockupSidebarExtras = {};
const camera = { isMoving: ref(false) };
</script>

<template>
  <div
    v-if="previews.drawings.value.length > 0"
    class="pointer-events-none invisible fixed top-0 left-0 -z-10 size-0 overflow-hidden"
    aria-hidden="true"
    inert
    data-dms-mockup-build-captures
  >
    <div
      v-for="(drawn, slot) in previews.drawings.value"
      :key="slot"
      :data-dms-mockup-overview-slot="drawn?.page.id"
    >
      <MockupOverviewSlot
        v-if="drawn"
        v-bind="drawn"
        :pages="pages"
        :categories="categories"
        :modules="modules"
        :settings="settings"
        :title="title"
        :mockup="name"
        :tenant="tenant"
        :sidebar="sidebars.get(drawn.page.id) ?? NO_EXTRAS"
        :is-moving="camera.isMoving"
        :variables="previewVariables"
        is-active
        @booted="previews.booted(slot)"
        @report="previews.report"
        @capture="previews.capture"
        @capture-failed="previews.captureFailed"
      />
    </div>
  </div>
</template>
