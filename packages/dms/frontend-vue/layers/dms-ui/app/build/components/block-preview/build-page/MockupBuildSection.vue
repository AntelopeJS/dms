<script setup lang="ts">
defineProps<{ title: string; count: number; hint?: string }>();
</script>

<template>
  <section class="border-default border-t-thin py-2 first-of-type:border-t-0">
    <div class="flex items-center gap-2 px-3 py-1">
      <slot name="lead" />
      <h2 class="text-highlighted flex-1 text-sm font-semibold">
        {{ title }}
        <span class="text-dimmed ms-1 tabular-nums">{{ count }}</span>
      </h2>
      <slot name="actions" />
    </div>
    <p v-if="hint" class="text-muted px-3 pb-1 text-xs">{{ hint }}</p>
    <ul>
      <slot />
    </ul>
  </section>
</template>
