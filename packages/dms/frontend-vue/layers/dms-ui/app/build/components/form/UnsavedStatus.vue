<script setup lang="ts">
interface UnsavedStatusProps {
  /** What is unsaved; empty, the line keeps its place (a hidden save bar). */
  text: string;
  /** The footer band's look: a ringed dot and 12.5px text. */
  isBand?: boolean;
}

const props = withDefaults(defineProps<UnsavedStatusProps>(), {
  isBand: false,
});
</script>

<template>
  <span
    class="text-muted flex min-w-0 items-center gap-2"
    :class="props.isBand && 'text-xs'"
    role="status"
  >
    <span
      class="text-warning size-[7px] shrink-0 rounded-full bg-current"
      :class="props.isBand && 'shadow-halo-sm'"
      aria-hidden="true"
    />
    <span class="truncate">{{ props.text }}</span>
  </span>
</template>
