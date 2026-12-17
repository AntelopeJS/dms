<script setup lang="ts">
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);
</script>

<template>
  <div
    class="flex items-center gap-3"
    role="img"
    :aria-label="s('icon_wells')"
    data-dms-icon-well-sample
  >
    <DmsIconWell icon="i-ph-package" size="xl" tone="primary" />
    <DmsIconWell icon="i-ph-users" size="sm" tone="success" />
    <span
      class="text-2xs font-label grid size-6.5 place-items-center rounded-(--dms-icon-well-radius-sm) bg-(--dms-accent-fill) font-bold text-(--dms-accent-on-fill) tabular-nums"
      data-dms-icon-well-sample-rank
    >
      1
    </span>
  </div>
</template>
