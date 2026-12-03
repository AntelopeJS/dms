<script setup lang="ts">
/**
 * The mark of a control whose value the design system sets at this reach,
 * where the theme's would show otherwise: a dot that turns into a reset
 * arrow under the pointer or the keyboard, and resets that control alone.
 */
const props = defineProps<{
  /** The control's name, for the tooltip and the screen reader. */
  label: string;
}>();
const emit = defineEmits<{ reset: [] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system.tuner";
</script>

<template>
  <UTooltip
    :content="{ 'data-dms-chrome': '' }"
    :text="t(`${K}.reset_one`, { name: props.label })"
  >
    <button
      type="button"
      class="group/changed focus-visible:ring-primary relative z-10 inline-flex size-4 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2"
      :aria-label="t(`${K}.reset_one`, { name: props.label })"
      data-dms-tuner-changed
      @pointerdown.stop
      @click.stop.prevent="emit('reset')"
    >
      <span
        class="bg-primary size-1.5 rounded-full group-hover/changed:hidden group-focus-visible/changed:hidden"
      />
      <UIcon
        name="i-ph-arrow-counter-clockwise"
        class="text-primary hidden size-3.5 group-hover/changed:block group-focus-visible/changed:block"
      />
    </button>
  </UTooltip>
</template>
