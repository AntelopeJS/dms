<script setup lang="ts">
/** The heading of the menu's Problems group: its name, and the count of what is wrong as a pill in the error colour on the right. */
interface Props {
  /** The group's name. */
  label: string;
  /** The count, as `1 error · 2 warnings`. */
  badge: string;
}

defineProps<Props>();
</script>

<template>
  <span class="flex w-full items-center justify-between gap-3">
    <span>{{ label }}</span>
    <span
      class="bg-error/10 text-error rounded-full px-1.5 py-px text-[11px] font-normal"
      data-dms-mockup-problems-badge
    >
      {{ badge }}
    </span>
  </span>
</template>
