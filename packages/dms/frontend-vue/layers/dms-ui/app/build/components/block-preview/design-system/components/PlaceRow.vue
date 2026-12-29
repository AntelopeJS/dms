<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>();
const { t } = useI18n();
</script>

<template>
  <DmsRowButton
    class="focus-visible:bg-elevated group/usage rounded-lg px-2 py-1.5"
  >
    <UIcon name="i-ph-browser" class="text-muted size-4 shrink-0" />
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="text-highlighted truncate text-xs">{{ title }}</span>
      <span v-if="subtitle" class="text-muted text-2xs font-label truncate">
        {{ subtitle }}
      </span>
    </span>
    <span
      class="text-muted group-hover/usage:text-highlighted flex shrink-0 items-center gap-1 text-xs"
    >
      {{ t("dms.mockup.design_system.go_to") }}
      <UIcon name="i-ph-arrow-right" class="size-3.5" />
    </span>
  </DmsRowButton>
</template>
