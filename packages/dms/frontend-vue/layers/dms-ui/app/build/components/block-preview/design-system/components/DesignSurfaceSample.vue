<script setup lang="ts">
import { ref } from "vue";

/**
 * What a card and a control draw around themselves: a card, which reads the
 * border width and the shadow of `surface`, an outline and a solid button, an
 * input and a pill tab, which read the three shadows of its controls.
 */
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);
const tab = ref("all");
const tabs = ["all", "active", "late"].map((value) => ({
  value,
  label: s(`tab_${value}`),
}));
</script>

<template>
  <div
    class="flex w-full max-w-72 flex-col gap-3"
    data-dms-surface-sample
    inert
  >
    <DmsCardPanel class="w-full" :title="s('card_title')">
      <p class="text-muted text-sm">{{ s("card_body") }}</p>
    </DmsCardPanel>
    <div class="flex items-center gap-2">
      <UButton
        color="neutral"
        variant="outline"
        icon="i-ph-plus"
        :label="s('button_neutral')"
      />
      <UButton color="primary" icon="i-ph-plus" :label="s('button_primary')" />
    </div>
    <UInput
      class="w-full"
      :placeholder="s('surface_input')"
      :aria-label="s('surface_input')"
    />
    <UTabs
      v-model="tab"
      class="w-full"
      :items="tabs"
      :content="false"
      variant="pill"
    />
  </div>
</template>
