<script setup lang="ts">
import DashboardSidebar from "../build/components/layout/DashboardSidebar.vue";
import EmptyLayoutBrand from "../build/components/layout/EmptyLayoutBrand.vue";
import LayoutContainer from "../build/components/layout/LayoutContainer.vue";
import LayoutFooter from "../build/components/layout/LayoutFooter.vue";
import PreviewTopBar from "../build/components/layout/PreviewTopBar.vue";
import { useSidebarState } from "../build/components/layout/sidebarState";
import MockupTenantBanner from "#dms-ui/app/entries/components/block-preview/MockupTenantBanner";
import SettingsShell from "../build/components/pages/settings/shell/SettingsShell.vue";
import { previewSettingsNav } from "../build/composables/settings/useSettingsNavigation";
import BlockPreviewSketch from "#dms-ui/app/entries/components/block-preview/BlockPreviewSketch";
import {
  PREVIEW_FRAME_ATTRIBUTE,
  previewHeader,
  previewNavigation,
  previewPadding,
  previewPageLayout,
} from "#dms-ui/app/entries/composables/block-preview/previewNavigation";
import { previewFrameOf } from "#dms-ui/app/entries/utils/blockPreview";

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

/**
 * The page's layout, drawn around the same slot whatever it is, so a page
 * that changes layout keeps its blocks mounted. The logo, the theme
 * toggle, the footer and the settings navigation are the layout's own, and
 * inert: a mockup changes no preference and opens no other page.
 */
const frame = computed(() => previewFrameOf(previewPageLayout.value));
providePageFillHeight(computed(() => frame.value.fillHeight));

const FLEX_COLUMN_CLASS = "flex flex-col";
/** `EmptyLayout`'s stage, which fills the frame as it fills the window. */
const EMPTY_STAGE_CLASS = "bg-muted relative isolate flex flex-1 flex-col";
/** The dashboard panel's body (`dashboardPanel.slots.body` in `app.config.ts`) under the drawn top bar: a scroller that keeps its scrollbar's gutter. */
const DASHBOARD_STAGE_CLASS = "overflow-y-auto [scrollbar-gutter:stable]";
/**
 * A dashboard page's padding, beside the container's side gutters: the
 * dashboard panel's top padding (`dashboardPanel.slots.body` in
 * `app.config.ts`) and `DashboardFrame`'s region bottom padding.
 */
const DASHBOARD_PADDING_CLASS = "pt-5 pb-12 lg:pt-7 lg:pb-16";
/** `EmptyLayout`'s main: its side gutters and bottom padding, which override the container's, with no width cap. */
const EMPTY_PADDING_CLASS = "px-3 pb-8 sm:px-5 sm:pb-10 lg:px-5";
/** `EmptyLayout`'s main top padding when the brand is left out. */
const EMPTY_TOP_PADDING_CLASS = "pt-3 sm:pt-5";
/** No padding: the container's side gutters taken off. */
const UNPADDED_CLASS = "px-0 sm:px-0 lg:px-0";

const settingsNav = computed(() => previewSettingsNav(previewNavigation.value));

const mainClass = computed(() =>
  frame.value.fillHeight || !frame.value.dashboard
    ? FLEX_COLUMN_CLASS
    : undefined,
);
const stageClass = computed(() => {
  if (!frame.value.dashboard) return EMPTY_STAGE_CLASS;
  return [
    previewNavigation.value && DASHBOARD_STAGE_CLASS,
    frame.value.fillHeight && PAGE_FILL_HEIGHT_CLASSES.column,
  ];
});
/** What holds the page's column and a custom layout's aside, side by side. */
const BODY_ROW_CLASS = "flex min-h-0 items-start gap-4";
const customHeader = computed(() => frame.value.custom?.header);
const customAside = computed(() => frame.value.custom?.aside);
const customFooter = computed(() => frame.value.custom?.footer);
const bodyClass = computed(() => {
  if (customAside.value) {
    return [BODY_ROW_CLASS, frame.value.fillHeight && "flex-1"];
  }
  return frame.value.fillHeight && PAGE_FILL_HEIGHT_CLASSES.column;
});
/** The page's padding, the only padding between the frame's edges and its blocks. */
const paddingClass = computed(() => {
  if (!(previewPadding.value ?? true)) return UNPADDED_CLASS;
  if (frame.value.dashboard) return DASHBOARD_PADDING_CLASS;
  return frame.value.brand
    ? EMPTY_PADDING_CLASS
    : [EMPTY_PADDING_CLASS, EMPTY_TOP_PADDING_CLASS];
});
const columnClass = computed(() => [
  paddingClass.value,
  frame.value.fillHeight && PAGE_FILL_HEIGHT_CLASSES.column,
  customAside.value && "min-w-0 flex-1",
]);
</script>

<template>
  <UDashboardGroup
    v-bind="frameAttribute"
    :persistent="false"
    unit="px"
    :class="FRAME_CLASS"
  >
    <DashboardSidebar
      v-if="previewNavigation && frame.dashboard"
      :navigation="previewNavigation"
    />
    <main
      class="bg-default min-w-0 flex-1"
      :class="mainClass"
      data-dms-page-content
    >
      <PreviewTopBar
        v-if="previewNavigation && frame.dashboard"
        :title="previewHeader?.title ?? previewNavigation.title ?? ''"
      />
      <MockupTenantBanner
        v-if="previewNavigation?.workspace"
        :workspace="previewNavigation.workspace"
      />
      <div :class="stageClass" data-dms-preview-stage>
        <EmptyLayoutBrand
          v-if="!frame.dashboard"
          :hide-brand="!frame.brand"
          inert
          data-dms-preview-brand
        />
        <div v-if="customHeader" data-dms-preview-layout-header>
          <BlockPreviewSketch :sketch="customHeader" />
        </div>
        <div :class="bodyClass" data-dms-preview-layout-body>
          <aside
            v-if="customAside?.side === 'start'"
            class="shrink-0"
            :style="{ width: `${customAside.width}px` }"
            data-dms-preview-layout-aside
          >
            <BlockPreviewSketch :sketch="customAside" />
          </aside>
          <LayoutContainer
            :full-width="frame.fullWidth"
            :class="columnClass"
            data-dms-preview-column
          >
            <SettingsShell
              :nav="frame.settings ? 'live' : 'none'"
              :fill-height="frame.fillHeight"
              :groups="settingsNav?.groups"
              :active="settingsNav?.active"
            >
              <slot />
            </SettingsShell>
          </LayoutContainer>
          <aside
            v-if="customAside?.side === 'end'"
            class="shrink-0"
            :style="{ width: `${customAside.width}px` }"
            data-dms-preview-layout-aside
          >
            <BlockPreviewSketch :sketch="customAside" />
          </aside>
        </div>
        <div v-if="customFooter" class="mt-auto" data-dms-preview-layout-footer>
          <BlockPreviewSketch :sketch="customFooter" />
        </div>
        <div v-if="frame.footer" inert class="mt-auto" data-dms-preview-footer>
          <LayoutFooter />
        </div>
      </div>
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
