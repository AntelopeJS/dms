<script setup lang="ts">
import { computed, inject } from "vue";
import { COMPONENT_PREVIEWS } from "../../../../composables/block-preview/componentPreviews";
import { shownTab } from "../../../../utils/componentSamples";
import type { ComponentCard } from "../../../../utils/designComposition";

/**
 * The tabs of a block card that draws several samples, one per display mode
 * of its block: a small segmented strip above the preview. A pick, the tab
 * the card already shows included, asks to select the card on that tab.
 */
const props = defineProps<{
  card: ComponentCard;
  /** The id of the tab the card shows; the first while none is picked. */
  tab: string | undefined;
}>();
const emit = defineEmits<{ pick: [tab: string] }>();
const stage = inject(COMPONENT_PREVIEWS, undefined);
const { t } = useI18n();
const tabs = computed(() => stage?.samplesOf(props.card.source) ?? []);
const items = computed(() =>
  tabs.value.map((sample) => ({
    label: sample.label ?? sample.id,
    value: sample.id,
  })),
);
const shown = computed(() => shownTab(tabs.value, props.tab)?.id);
</script>

<template>
  <div v-if="tabs.length > 1" class="mb-4" data-dms-component-card-tabs>
    <DmsSegmentedControl
      size="xs"
      :items="items"
      :model-value="shown"
      :aria-label="t('dms.mockup.design_system.sample_tabs')"
      @click.stop
      @update:model-value="emit('pick', String($event))"
      @reselect="emit('pick', String($event))"
    />
  </div>
</template>
