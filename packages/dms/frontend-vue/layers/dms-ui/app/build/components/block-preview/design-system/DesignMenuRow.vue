<script setup lang="ts">
defineProps<{ icon: string; label: string }>();
</script>

<template>
  <DmsRowButton class="rounded-md px-2 py-1.5">
    <UIcon :name="icon" class="text-muted size-4 shrink-0" />
    <span class="text-highlighted min-w-0 flex-1 text-sm">{{ label }}</span>
  </DmsRowButton>
</template>
