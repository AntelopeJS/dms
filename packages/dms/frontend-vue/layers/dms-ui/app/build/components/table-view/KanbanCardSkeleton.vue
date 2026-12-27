<script setup lang="ts">
defineProps<{ fieldCount: number }>();

const { t } = useI18n();
</script>

<template>
  <div
    class="border-default grid gap-2 rounded-(--dms-radius-card) border-(length:--dms-card-border-width) bg-(--dms-surface-card) px-3 pt-2.5 pb-2.75 shadow-(--dms-card-shadow)"
  >
    <div class="-mb-0.5 flex min-h-5 items-center">
      <USkeleton :aria-label="t('dms.a11y.loading')" class="h-2.5 w-10" />
    </div>
    <div class="flex h-4.25 items-center">
      <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3 w-3/4" />
    </div>
    <div
      v-for="n in fieldCount"
      :key="n"
      class="-mt-0.5 flex h-4.5 items-center"
    >
      <USkeleton :aria-label="t('dms.a11y.loading')" class="h-2.5 w-1/2" />
    </div>
  </div>
</template>
