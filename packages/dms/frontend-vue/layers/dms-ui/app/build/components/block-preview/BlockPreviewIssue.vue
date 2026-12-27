<script setup lang="ts">
import { defineAsyncComponent, inject } from "vue";
import type { PreviewIssue } from "../../utils/blockPreview";
import { IN_BLOCK_PREVIEW_KEY } from "../../utils/previewFixturesOnly";

defineOptions({ inheritAttrs: false });

const props = defineProps<{ issue: PreviewIssue }>();
const UnknownComponent = defineAsyncComponent(
  () => import("../../unknown-component/UnknownComponent.vue"),
);

const { t } = useI18n();
const isDevelopment = import.meta.env.DEV;
const isInPreview = inject(IN_BLOCK_PREVIEW_KEY, false);
const isUnknownOnPage = computed(
  () => props.issue.key === "unknown_component" && !isInPreview,
);
const message = computed(() =>
  t(`dms.block_preview.${props.issue.key}`, {
    name: props.issue.name,
    value: props.issue.value ?? "",
  }),
);
</script>

<template>
  <div v-if="isUnknownOnPage" class="space-y-6">
    <UAlert
      v-if="isDevelopment"
      color="warning"
      variant="subtle"
      icon="i-ph-warning"
      :title="message"
      :description="t('dms.unknown_component.check')"
      :data-dms-preview-issue="issue.key"
    />
    <UnknownComponent v-else :name="issue.name" />
    <slot v-for="slot in Object.keys($slots)" :key="slot" :name="slot" />
  </div>
  <UAlert
    v-else
    color="warning"
    variant="subtle"
    icon="i-ph-warning"
    :title="message"
    :data-dms-preview-issue="issue.key"
  />
</template>
