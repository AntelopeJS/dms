<script setup lang="ts">
const CONTAINER_SKELETON_FIELDS = 4;

const { t } = useI18n();
</script>

<template>
  <div class="grid gap-4 @min-[560px]:grid-cols-2" aria-busy="true">
    <div
      v-for="field in CONTAINER_SKELETON_FIELDS"
      :key="field"
      class="flex flex-col gap-2"
    >
      <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3 w-24" />
      <USkeleton :aria-label="t('dms.a11y.loading')" class="h-8 w-full" />
    </div>
  </div>
</template>
