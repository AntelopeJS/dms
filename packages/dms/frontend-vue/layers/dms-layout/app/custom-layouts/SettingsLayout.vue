<script setup lang="ts">
import DashboardFrame from "../build/components/layout/DashboardFrame.vue";
import DashboardPageBody from "../build/components/layout/DashboardPageBody.vue";
import type { PageLayoutProps } from "../build/components/layout/layoutProps";
import SettingsShell from "../build/components/pages/settings/shell/SettingsShell.vue";

const props = withDefaults(defineProps<PageLayoutProps>(), {
  hideHeader: false,
  fillHeight: false,
  icon: "i-ph-file",
  headerActions: () => [],
});
</script>

<template>
  <DashboardFrame :full-width="false" :fill-height="props.fillHeight">
    <SettingsShell>
      <DashboardPageBody
        :hide-header="props.hideHeader"
        :icon="props.icon"
        :title="props.title"
        :description="props.description"
        :header-actions="props.headerActions"
        :header-actions-query="props.headerActionsQuery"
        :header-actions-params="props.headerActionsParams"
        header-class="pb-5"
      >
        <slot />
      </DashboardPageBody>
    </SettingsShell>
  </DashboardFrame>
</template>
