<script setup lang="ts">
import Footer from "../build/components/layout/LayoutFooter.vue";

defineOptions({
  inheritAttrs: false,
});

interface Props {
  /** Leave out the logo and the theme toggle (`EmptyLayout({ hideBrand })`). */
  hideBrand?: boolean;
  /** Leave out the footer (`EmptyLayout({ hideFooter })`). */
  hideFooter?: boolean;
  /** The page fills the height of the window (`EmptyLayout({ fillHeight })`). */
  fillHeight?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  hideBrand: false,
  hideFooter: false,
  fillHeight: false,
});

providePageFillHeight(toRef(props, "fillHeight"));

const DARK_CLASS = "dark";

const STAGE_GROWING_CLASS = "min-h-screen overflow-hidden";
const STAGE_FILLING_CLASS = "h-dvh overflow-x-hidden overflow-y-auto";
const MAIN_PADDING_CLASS = "px-3 pb-8 sm:px-5 sm:pb-10";
const MAIN_TOP_PADDING_CLASS = "pt-3 sm:pt-5";

const stageClass = computed(() =>
  props.fillHeight ? STAGE_FILLING_CLASS : STAGE_GROWING_CLASS,
);
const mainClass = computed(() => [
  MAIN_PADDING_CLASS,
  props.hideBrand ? MAIN_TOP_PADDING_CLASS : undefined,
  props.fillHeight ? PAGE_FILL_HEIGHT_CLASSES.region : "flex-1",
]);

const { t } = useI18n();
const colorModePreference = useColorModePreference();

function toggleColorMode(): void {
  const isDark = document.documentElement.classList.contains(DARK_CLASS);
  colorModePreference.value = isDark ? "light" : "dark";
}
</script>

<template>
  <!-- v2 .au-stage: the canvas with, in dark only, a cyan glow centred
       behind the card. -->
  <div class="bg-muted relative isolate flex flex-col" :class="stageClass">
    <div
      aria-hidden="true"
      class="pointer-events-none absolute top-[150px] left-1/2 -z-10 h-[560px] w-[720px] max-w-full -translate-x-1/2 bg-(image:--dms-stage-glow)"
    />

    <template v-if="!props.hideBrand">
      <UButton
        variant="ghost"
        color="neutral"
        square
        class="text-muted hover:text-highlighted absolute top-3.5 right-4 z-10"
        :title="t('empty_layout.theme_toggle')"
        :aria-label="t('empty_layout.theme_toggle')"
        @click="toggleColorMode"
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
    </template>

    <!-- Named so a module's overlay can measure the region a page occupies,
         the same way DefaultLayout marks its container. -->
    <main :class="mainClass" data-dms-page-content>
      <slot />
    </main>

    <Footer v-if="!props.hideFooter" />
  </div>
</template>
