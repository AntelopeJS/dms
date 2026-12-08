<script setup lang="ts">
/**
 * Draws its slot as it is, or, when `frozen`, as a built block the preview
 * only shows: its content is inert, a transparent layer over it takes the
 * pointer and says `blocked` on a click, and a badge tells it is real and
 * read-only. A block that fills its frame passes `fillClass`, which the
 * wrapper and the inert content take so the block keeps filling it.
 */
const { frozen, fillClass = undefined } = defineProps<{
  frozen: boolean;
  fillClass?: string;
}>();
const emit = defineEmits<{ blocked: [] }>();

const { t } = useI18n();
</script>

<template>
  <div
    v-if="frozen"
    class="relative isolate has-[[data-dms-preview-frozen-content]:empty]:hidden"
    :class="fillClass"
    data-dms-preview-frozen
  >
    <div inert :class="fillClass" data-dms-preview-frozen-content>
      <slot />
    </div>
    <div
      class="absolute inset-0 z-10"
      data-dms-preview-frozen-layer
      @click="emit('blocked')"
    />
    <UBadge
      color="neutral"
      variant="subtle"
      size="sm"
      class="pointer-events-none absolute end-2 top-2 z-10"
      data-dms-preview-frozen-badge
    >
      {{ t("dms.block_preview.frozen_badge") }}
    </UBadge>
  </div>
  <slot v-else />
</template>
