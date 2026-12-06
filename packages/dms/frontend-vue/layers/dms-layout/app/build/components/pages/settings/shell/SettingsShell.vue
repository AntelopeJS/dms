<script setup lang="ts">
import type { SettingsNavGroup } from "../../../../composables/settings/useSettingsNavigation";
import SettingsNav from "./SettingsNav.vue";

interface Props {
  /**
   * The settings navigation beside the page: `live`, `inert` (drawn without
   * opening a page, in a mockup preview), or `none` (the page alone).
   */
  nav?: "live" | "inert" | "none";
  /** The page takes the height the shell is given (`fillHeight`). */
  fillHeight?: boolean;
  /**
   * The navigation's groups, in place of the settings pages the site layout
   * lists: another app's settings, as a mockup preview draws them.
   */
  groups?: SettingsNavGroup[];
  /** With `groups`, the `fullId` of the page drawn as the current one. */
  active?: string;
}

const props = withDefaults(defineProps<Props>(), {
  nav: "live",
  fillHeight: false,
  groups: undefined,
  active: undefined,
});

const GRID_CLASS =
  "mx-auto grid w-full max-w-[1200px] gap-4 lg:grid-cols-[216px_minmax(0,1fr)] lg:gap-6 xl:gap-10";
const CONTENT_CLASS = "@container/settings min-w-0";

const fillClass = computed(() =>
  props.fillHeight ? PAGE_FILL_HEIGHT_CLASSES.column : undefined,
);
const rootClass = computed(() => [
  props.nav !== "none" && GRID_CLASS,
  fillClass.value,
]);
const contentClass = computed(() => [
  props.nav !== "none" && CONTENT_CLASS,
  fillClass.value,
]);
</script>

<template>
  <!-- v2 settings shell: one width for every settings page, the nav column
       sticking while the content scrolls. top-0: the scroll area's own top
       padding already gives the gap; any extra offset pushed the nav below
       its place whenever the content was tall enough, so it jumped on page
       changes and sat higher on short pages. -->
  <div :class="rootClass">
    <SettingsNav
      v-if="props.nav !== 'none'"
      :groups="props.groups"
      :active="props.active"
      :inert="props.nav === 'inert' || undefined"
      class="lg:sticky lg:top-0 lg:self-start"
    />
    <!-- The content column is a size container: at lg the app sidebar and
         this nav leave it narrower than a phone in landscape, so the pages
         lay out from its width (@…/settings variants), not the viewport's. -->
    <div :class="contentClass">
      <slot />
    </div>
  </div>
</template>
