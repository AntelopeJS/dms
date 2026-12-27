<script setup lang="ts">
import { useUnknownComponentReport } from "./useUnknownComponentReport";

const props = defineProps<{ name: string }>();

const { t } = useI18n();
useUnknownComponentReport(() => props.name);
</script>

<template>
  <UAlert
    color="neutral"
    variant="subtle"
    icon="i-ph-info"
    :title="t('dms.unknown_component.message')"
    data-dms-preview-issue="unknown_component"
  />
</template>
