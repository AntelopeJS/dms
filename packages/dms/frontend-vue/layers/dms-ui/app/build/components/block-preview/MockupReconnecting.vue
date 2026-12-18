<script setup lang="ts">
const { t } = useI18n();
</script>

<template>
  <div
    class="bg-muted/80 absolute inset-0 z-40 flex items-center justify-center gap-2 backdrop-blur-(--dms-blur-chrome)"
    role="status"
    data-dms-mockup-reconnecting
  >
    <UIcon
      name="i-ph-arrows-clockwise"
      class="text-muted size-5 animate-spin motion-reduce:animate-none"
    />
    <p class="text-muted text-sm">{{ t("dms.mockup.disconnected") }}</p>
  </div>
</template>
