<script setup lang="ts">
import { computed } from "vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/**
 * The zoom controls of the Overview and of a page: out, the zoom in percent,
 * in, and fit. `zoom` is a getter, which only this component calls, so a zoom
 * redraws these buttons and not the view they sit over: the Overview keeps
 * its frames at their screen size with the CSS custom property `--dms-zoom`.
 * The parent places the controls.
 */
const props = defineProps<{
  /** The zoom now, 1 being 100%. */
  zoom: () => number;
  /** The view the controls zoom, for the tests and the page's own styles to tell two apart. */
  scope: "overview" | "page";
  /** What fit does, which the button names. */
  fitLabel: string;
}>();

const emit = defineEmits<{ step: [direction: 1 | -1]; fit: [] }>();

const { t } = useI18n();
const percent = computed(() => Math.round(props.zoom() * 100));
</script>

<template>
  <div
    class="border-default bg-default flex items-center gap-0.5 rounded-md border p-0.5 shadow-sm"
    role="group"
    :aria-label="t('dms.mockup.overview_zoom')"
    :data-dms-mockup-zoom-scope="scope"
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
        @click="emit('step', -1)"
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
        @click="emit('step', 1)"
      />
    </MockupShortcutTip>
    <MockupShortcutTip :label="fitLabel" shortcut="fit_all">
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-arrows-out"
        :aria-label="fitLabel"
        data-dms-mockup-overview-fit
        @click="emit('fit')"
      />
    </MockupShortcutTip>
  </div>
</template>
