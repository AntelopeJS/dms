<script setup lang="ts">
defineProps<{
  /** The number of the version previewed. */
  seq: number;
  hasNewer: boolean;
  isRestoring: boolean;
  /** What the banner says of the version; "Version {seq} read-only" when it names none. */
  label?: string;
  /** What the button that leaves the preview says; "Back to current" when it names none. */
  backLabel?: string;
}>();
const emit = defineEmits<{ restore: []; back: [] }>();

const { t } = useI18n();
</script>

<template>
  <div
    class="border-default bg-warning/10 border-b-thin flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"
    role="status"
    data-dms-mockup-version-banner
  >
    <UIcon name="i-ph-clock-counter-clockwise" class="text-warning size-4" />
    <span class="text-highlighted font-medium">
      {{ label ?? t("dms.mockup.history_viewing", { number: seq }) }}
    </span>
    <span v-if="hasNewer" class="text-muted text-xs" data-dms-mockup-newer>
      {{ t("dms.mockup.history_newer") }}
    </span>
    <div class="ms-auto flex gap-2">
      <UButton
        size="xs"
        color="primary"
        icon="i-ph-arrow-u-up-left"
        :disabled="isRestoring"
        data-dms-mockup-restore
        @click="emit('restore')"
      >
        {{ t("dms.mockup.history_restore") }}
      </UButton>
      <UButton
        size="xs"
        color="neutral"
        variant="soft"
        data-dms-mockup-back-to-current
        @click="emit('back')"
      >
        {{ backLabel ?? t("dms.mockup.history_back") }}
      </UButton>
    </div>
  </div>
</template>
