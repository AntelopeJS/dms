<script setup lang="ts">
import { computed } from "vue";
import {
  OVERVIEW_GROUPINGS,
  type OverviewGrouping,
} from "../../utils/mockupOverviewGrouping";

/**
 * Group by, floating over the Overview: how its pages are grouped, by
 * category or by domain. It keeps the arrow keys, which move between its two
 * choices, from the canvas, which pans on them. A fit keeps the frames clear
 * of it.
 */
const props = defineProps<{ grouping: OverviewGrouping }>();
const emit = defineEmits<{ group: [grouping: OverviewGrouping] }>();

const { t } = useI18n();
const items = computed(() =>
  OVERVIEW_GROUPINGS.map((value) => ({
    value,
    label: t(`dms.mockup.overview_group_${value}`),
  })),
);

function choose(value: string | number | undefined): void {
  const grouping = OVERVIEW_GROUPINGS.find((entry) => entry === value);
  if (grouping) emit("group", grouping);
}
</script>

<template>
  <div
    class="bg-default ring-default flex items-center gap-2 rounded-lg p-1 ps-3 shadow-md ring"
    data-dms-mockup-overview-grouping
    data-dms-canvas-cover="corner"
    @keydown.up.stop
    @keydown.down.stop
    @keydown.left.stop
    @keydown.right.stop
  >
    <span class="text-muted text-xs" aria-hidden="true">
      {{ t("dms.mockup.overview_group_by") }}
    </span>
    <DmsSegmentedControl
      :model-value="props.grouping"
      :items="items"
      :aria-label="t('dms.mockup.overview_group_by')"
      @update:model-value="choose"
    />
  </div>
</template>
