<script setup lang="ts">
import { computed } from "vue";
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";
import { zoomPercent } from "../../utils/mockupOverview";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/**
 * The Overview's zoom controls: out, the zoom in percent, in, and fit. This
 * is the one part of the Overview that every zoom redraws: the frames redraw
 * only when the zoom crosses the Open button's threshold, and the CSS custom
 * property `--dms-zoom` keeps their pieces at their screen size.
 */
const props = defineProps<{ overview: MockupOverview }>();

const { t } = useI18n();
const percent = computed(() => zoomPercent(props.overview.camera.value.zoom));
</script>

<template>
  <div
    class="border-default bg-default absolute end-3 bottom-3 z-40 flex items-center gap-0.5 rounded-md border p-0.5 shadow-sm"
    role="group"
    :aria-label="t('dms.mockup.overview_zoom')"
    data-dms-mockup-overview-zoom
  >
    <MockupShortcutTip :label="t('dms.mockup.overview_zoom_out')">
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-minus"
        :aria-label="t('dms.mockup.overview_zoom_out')"
        data-dms-mockup-overview-zoom-out
        @click="overview.step(-1)"
      />
    </MockupShortcutTip>
    <span
      class="text-muted w-11 text-center text-xs tabular-nums"
      data-dms-mockup-overview-zoom-level
    >
      {{ percent }}%
    </span>
    <MockupShortcutTip :label="t('dms.mockup.overview_zoom_in')">
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-plus"
        :aria-label="t('dms.mockup.overview_zoom_in')"
        data-dms-mockup-overview-zoom-in
        @click="overview.step(1)"
      />
    </MockupShortcutTip>
    <MockupShortcutTip :label="t('dms.mockup.overview_fit')" shortcut="fit_all">
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-arrows-out"
        :aria-label="t('dms.mockup.overview_fit')"
        data-dms-mockup-overview-fit
        @click="overview.fitAll()"
      />
    </MockupShortcutTip>
  </div>
</template>
