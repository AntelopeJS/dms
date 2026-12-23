<script setup lang="ts">
defineProps<{ title: string; count: number; hint?: string }>();
</script>

<template>
  <section class="space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-highlighted text-sm font-semibold">
        {{ title }}
        <span class="text-dimmed ms-1 tabular-nums">{{ count }}</span>
      </h2>
      <slot name="actions" />
    </div>
    <p v-if="hint" class="text-muted text-xs">{{ hint }}</p>
    <slot />
  </section>
</template>
