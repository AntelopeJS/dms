<script setup lang="ts">
defineProps<{ title: string }>();
</script>

<template>
  <header class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
    <div class="min-w-0 flex-1 basis-56">
      <h2
        class="text-highlighted text-base font-semibold break-words"
        data-dms-mockup-build-picked
      >
        {{ title }}
      </h2>
      <div class="text-muted flex flex-wrap items-center gap-x-3 text-sm">
        <slot />
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
