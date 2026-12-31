<script setup lang="ts">
import { computed } from "vue";
import type { MockupSpace } from "../../utils/mockup";

/**
 * The Space control, floating over the Overview: every page, or the pages of
 * one space of the mockup. It keeps the arrow keys, which move between its
 * choices, from the canvas, which pans on them. A fit keeps the frames clear
 * of it.
 */
const props = defineProps<{ spaces: readonly MockupSpace[] }>();
const space = defineModel<string | undefined>("space");

/** The segment of every page: no space id is empty, as an id is a slug. */
const ALL = "";

const { t } = useI18n();
const { processI18n } = useTranslation();
const items = computed(() => [
  { value: ALL, label: t("dms.mockup.overview_space_all") },
  ...props.spaces.map(({ id, title }) => ({
    value: id,
    label: processI18n(title),
  })),
]);

function choose(value: string | number | undefined): void {
  space.value = props.spaces.find(({ id }) => id === value)?.id;
}
</script>

<template>
  <div
    class="bg-default ring-default flex items-center gap-2 rounded-lg p-1 ps-3 shadow-md ring"
    data-dms-mockup-overview-spaces
    data-dms-canvas-cover="corner"
    @keydown.up.stop
    @keydown.down.stop
    @keydown.left.stop
    @keydown.right.stop
  >
    <span class="text-muted text-xs" aria-hidden="true">
      {{ t("dms.mockup.overview_space") }}
    </span>
    <DmsSegmentedControl
      :model-value="space ?? ALL"
      :items="items"
      :aria-label="t('dms.mockup.overview_space')"
      @update:model-value="choose"
    />
  </div>
</template>
