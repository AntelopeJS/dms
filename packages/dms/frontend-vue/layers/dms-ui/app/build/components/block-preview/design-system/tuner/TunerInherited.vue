<script setup lang="ts">
/**
 * The line under a control whose value is set at a wider reach than the one
 * "Apply to" is on: where it is set, as a way to go there. It has no dot: the
 * dot marks a value set at this reach.
 */
const props = defineProps<{
  /** The name of the reach the value is set at: "All buttons", "Primary". */
  reach: string;
}>();
const emit = defineEmits<{ jump: [] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system.tuner";
</script>

<template>
  <p
    class="text-dimmed flex min-w-0 items-center gap-1 text-[11px] leading-4"
    data-dms-tuner-inherited
  >
    <span class="shrink-0">{{ t(`${K}.set_on`) }}</span>
    <button
      type="button"
      class="text-muted hover:text-highlighted focus-visible:ring-primary inline-flex min-w-0 items-center gap-0.5 rounded-sm underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-2"
      :title="t(`${K}.set_on_hint`, { reach: props.reach })"
      @click="emit('jump')"
    >
      <span class="truncate">{{ props.reach }}</span>
      <UIcon name="i-ph-arrow-up-right" class="size-3 shrink-0" />
    </button>
  </p>
</template>
