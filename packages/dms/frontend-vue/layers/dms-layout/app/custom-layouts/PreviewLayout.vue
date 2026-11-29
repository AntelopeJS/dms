<script setup lang="ts">
import DashboardSidebar from "../build/components/layout/DashboardSidebar.vue";
import PreviewTopBar from "../build/components/layout/PreviewTopBar.vue";
import { useSidebarState } from "../build/components/layout/sidebarState";
import MockupTenantBanner from "#dms-ui/app/entries/components/block-preview/MockupTenantBanner";
import {
  PREVIEW_FRAME_ATTRIBUTE,
  previewHeader,
  previewNavigation,
} from "#dms-ui/app/entries/composables/block-preview/previewNavigation";

defineOptions({
  inheritAttrs: false,
});

/**
 * Nothing around the blocks, so an embedding page sizes the iframe to them and
 * a capture crops to them.
 *
 * The frame grows with its content, and keeps the sidebar's size to itself,
 * never in the dashboard's storage. A mockup's sidebar starts open whatever
 * the dashboard's starts as, so its pages show.
 */
const FRAME_CLASS = "static inset-auto items-stretch overflow-visible";

useSidebarState().collapsed.value = false;

const frameAttribute = { [PREVIEW_FRAME_ATTRIBUTE]: "" };
</script>

<template>
  <UDashboardGroup
    v-bind="frameAttribute"
    :persistent="false"
    unit="px"
    :class="FRAME_CLASS"
  >
    <DashboardSidebar
      v-if="previewNavigation"
      :navigation="previewNavigation"
    />
    <main class="bg-default min-w-0 flex-1" data-dms-page-content>
      <PreviewTopBar
        v-if="previewNavigation"
        :title="previewHeader?.title ?? previewNavigation.title ?? ''"
      />
      <MockupTenantBanner
        v-if="previewNavigation?.workspace"
        :workspace="previewNavigation.workspace"
      />
      <slot />
    </main>
  </UDashboardGroup>
</template>

<style>
[data-dms-preview-frame] {
  min-height: var(--dms-preview-min-height, 0px);
}

/* A transparent preview (`transparent: true`) lets the embedding page's own
   background show through the iframe, e.g. a docs site in dark mode. */
html:has([data-dms-preview-transparent]),
html:has([data-dms-preview-transparent]) body,
html:has([data-dms-preview-transparent]) [data-dms-page-content] {
  background: transparent;
}

/* A browser paints an opaque backdrop behind an iframe whose color scheme
   differs from the embedding page's: declare the theme's own scheme, so a dark
   docs page (`color-scheme: dark`) shows through a dark preview. */
html.dark:has([data-dms-preview-transparent]) {
  color-scheme: dark;
}

html.light:has([data-dms-preview-transparent]) {
  color-scheme: light;
}
</style>
