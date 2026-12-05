<script setup lang="ts">
defineProps<{
  /** Whether the first state arrived, so the AI is writing the mockup, and not the viewer still waiting for it. */
  isWriting: boolean;
  /** Why `spec.json` does not read, shown in place of the wait. */
  unreadable?: string;
}>();

const { t } = useI18n();
</script>

<template>
  <div
    class="flex h-full flex-col items-center justify-center gap-2"
    data-dms-mockup-empty
  >
    <template v-if="unreadable">
      <UIcon name="i-ph-warning" class="text-warning size-6" />
      <p
        class="text-toned max-w-lg px-6 text-center text-sm"
        data-dms-mockup-unreadable
      >
        {{ unreadable }}
      </p>
    </template>
    <template v-else>
      <UIcon
        name="i-ph-sparkle"
        class="text-primary size-6 animate-pulse motion-reduce:animate-none"
      />
      <p class="text-muted text-sm">
        {{ isWriting ? t("dms.mockup.writing") : t("dms.mockup.waiting") }}
      </p>
    </template>
  </div>
</template>
