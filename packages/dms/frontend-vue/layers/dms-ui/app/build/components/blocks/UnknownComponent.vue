<script setup lang="ts">
import { useUnknownComponentReport } from "../../composables/blocks/useUnknownComponentReport";

const props = defineProps<{ name: string }>();

const { t } = useI18n();
const isDevelopment = import.meta.env.DEV;

if (!isDevelopment) useUnknownComponentReport(() => props.name);
</script>

<template>
  <div class="space-y-6">
    <UAlert
      v-if="isDevelopment"
      color="warning"
      variant="subtle"
      icon="i-ph-warning"
      :title="t('dms.block_preview.unknown_component', { name })"
      :description="t('dms.unknown_component.check')"
      data-dms-preview-issue="unknown_component"
    />
    <UAlert
      v-else
      color="neutral"
      variant="subtle"
      icon="i-ph-info"
      :title="t('dms.unknown_component.message')"
      data-dms-preview-issue="unknown_component"
    />
    <slot />
  </div>
</template>
