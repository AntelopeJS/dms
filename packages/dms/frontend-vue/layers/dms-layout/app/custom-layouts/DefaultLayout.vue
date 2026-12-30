<script setup lang="ts">
import DashboardFrame from "../build/components/layout/DashboardFrame.vue";
import DashboardPageBody from "../build/components/layout/DashboardPageBody.vue";
import type { PageLayoutProps } from "../build/components/layout/layoutProps";

interface Props extends PageLayoutProps {
  fullWidth?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  fullWidth: true,
  hideHeader: false,
  fillHeight: false,
  icon: "i-ph-file",
  headerActions: () => [],
});
</script>

<template>
  <DashboardFrame :full-width="props.fullWidth" :fill-height="props.fillHeight">
    <DashboardPageBody
      :hide-header="props.hideHeader"
      :icon="props.icon"
      :title="props.title"
      :description="props.description"
      :header-actions="props.headerActions"
      :header-actions-query="props.headerActionsQuery"
      :header-actions-params="props.headerActionsParams"
    >
      <slot />
    </DashboardPageBody>
  </DashboardFrame>
</template>
