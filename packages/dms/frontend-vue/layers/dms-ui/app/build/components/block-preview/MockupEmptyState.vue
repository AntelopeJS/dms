<script setup lang="ts">
defineProps<{
  /** Whether the first state arrived, so the AI is writing the mockup, and not the viewer still waiting for it. */
  isWriting: boolean;
}>();

const { t } = useI18n();
</script>

<template>
  <div
    class="flex h-full flex-col items-center justify-center gap-2"
    data-dms-mockup-empty
  >
    <UIcon
      name="i-ph-sparkle"
      class="text-primary size-6 animate-pulse motion-reduce:animate-none"
    />
    <p class="text-muted text-sm">
      {{ isWriting ? t("dms.mockup.writing") : t("dms.mockup.waiting") }}
    </p>
  </div>
</template>
