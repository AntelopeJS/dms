<script setup lang="ts">
import type { PreviewIssue } from "../../utils/blockPreview";
import UnknownComponent from "../blocks/UnknownComponent.vue";

defineOptions({ inheritAttrs: false });

const props = defineProps<{ issue: PreviewIssue }>();

const { t } = useI18n();
const message = computed(() =>
  t(`dms.block_preview.${props.issue.key}`, {
    name: props.issue.name,
    value: props.issue.value ?? "",
  }),
);
</script>

<template>
  <UnknownComponent v-if="issue.key === 'unknown_component'" :name="issue.name">
    <slot v-for="slot in Object.keys($slots)" :key="slot" :name="slot" />
  </UnknownComponent>
  <UAlert
    v-else
    color="warning"
    variant="subtle"
    icon="i-ph-warning"
    :title="message"
    :data-dms-preview-issue="issue.key"
  />
</template>
