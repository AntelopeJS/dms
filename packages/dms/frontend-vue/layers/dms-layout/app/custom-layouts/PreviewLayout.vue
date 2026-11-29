<script setup lang="ts">
import DashboardSidebar from "../build/components/layout/DashboardSidebar.vue";
import LayoutFooter from "../build/components/layout/LayoutFooter.vue";
import PreviewTopBar from "../build/components/layout/PreviewTopBar.vue";
import { useSidebarState } from "../build/components/layout/sidebarState";
import SettingsNav from "../build/components/pages/settings/shell/SettingsNav.vue";
import {
  PREVIEW_FRAME_ATTRIBUTE,
  previewHeader,
  previewNavigation,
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

const { t } = useI18n();

const frameAttribute = { [PREVIEW_FRAME_ATTRIBUTE]: "" };

/**
 * The page's layout, drawn around the same slot whatever it is, so a page
 * that changes layout keeps its blocks mounted. The logo, the theme toggle,
 * the footer and the settings navigation are drawn as the layout draws them,
 * and inert: a mockup changes no preference and opens no other page.
 */
const frame = computed(() => previewFrameOf(previewPageLayout.value));
providePageFillHeight(computed(() => frame.value.fillHeight));

const FLEX_COLUMN_CLASS = "flex flex-col";
/** `EmptyLayout`'s stage, which fills the frame as it fills the window. */
const EMPTY_STAGE_CLASS = "bg-muted relative isolate flex flex-1 flex-col";
/** `FormPageLayout`'s readable column, the width of `UContainer`. */
const READABLE_COLUMN_CLASS = "mx-auto w-full max-w-(--ui-container)";
/** `SettingsShell`'s grid: the settings navigation, then the page. */
const SETTINGS_SHELL_CLASS =
  "mx-auto grid w-full max-w-[1200px] gap-4 lg:grid-cols-[216px_minmax(0,1fr)] lg:gap-6 xl:gap-10";
const SETTINGS_PAGE_CLASS = "@container/settings min-w-0";

const mainClass = computed(() =>
  frame.value.fillHeight || !frame.value.dashboard
    ? FLEX_COLUMN_CLASS
    : undefined,
);
const stageClass = computed(() => {
  if (!frame.value.dashboard) return EMPTY_STAGE_CLASS;
  return frame.value.fillHeight ? PAGE_FILL_HEIGHT_CLASSES.column : undefined;
});
const columnClass = computed(() => [
  !frame.value.fullWidth && READABLE_COLUMN_CLASS,
  frame.value.fillHeight && PAGE_FILL_HEIGHT_CLASSES.column,
]);
const shellClass = computed(() => [
  frame.value.settings && SETTINGS_SHELL_CLASS,
  frame.value.fillHeight && PAGE_FILL_HEIGHT_CLASSES.column,
]);
const pageClass = computed(() => [
  frame.value.settings && SETTINGS_PAGE_CLASS,
  frame.value.fillHeight && PAGE_FILL_HEIGHT_CLASSES.column,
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
      <div :class="stageClass" data-dms-preview-stage>
        <div
          v-if="!frame.dashboard"
          aria-hidden="true"
          class="pointer-events-none absolute top-[150px] left-1/2 -z-10 h-[560px] w-[720px] max-w-full -translate-x-1/2 bg-(image:--dms-stage-glow)"
        />
        <div v-if="frame.brand" inert data-dms-preview-brand>
          <UButton
            variant="ghost"
            color="neutral"
            square
            class="text-muted absolute top-3.5 right-4 z-10"
            :aria-label="t('empty_layout.theme_toggle')"
          >
            <UIcon
              name="i-ph-sun-light"
              class="hidden size-[18px] dark:inline-block"
            />
            <UIcon name="i-ph-moon-light" class="size-[18px] dark:hidden" />
          </UButton>
          <header class="mt-9 mb-3.5 flex w-full justify-center">
            <DmsAppLogo class="h-14 w-auto" />
          </header>
        </div>
        <div :class="columnClass">
          <div :class="shellClass">
            <SettingsNav
              v-if="frame.settings"
              inert
              class="lg:sticky lg:top-0 lg:self-start"
            />
            <div :class="pageClass">
              <slot />
            </div>
          </div>
        </div>
        <div
          v-if="frame.footer"
          inert
          class="mt-auto"
          data-dms-preview-footer
        >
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
