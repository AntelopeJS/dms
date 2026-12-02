<script setup lang="ts">
/** The project's own compositions: none yet, and how they come. */
const { t } = useI18n();
const K = "dms.mockup.design_system";
</script>

<template>
  <section
    class="flex flex-col gap-3"
    data-dms-chrome
    data-dms-design-family="compositions"
  >
    <p class="text-toned text-xs">{{ t(`${K}.compositions_empty`) }}</p>
    <p class="text-muted text-xs leading-relaxed">
      {{ t(`${K}.compositions_hint`) }}
    </p>
  </section>
</template>
