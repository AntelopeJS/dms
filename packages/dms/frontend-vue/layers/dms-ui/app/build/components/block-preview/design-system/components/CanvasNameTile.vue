<script setup lang="ts">
/** A card's name drawn over its body while the canvas is zoomed out past the tile zoom, at most two lines, the whole name in its tooltip. */
const props = defineProps<{ name: string; tone?: "warning" }>();
</script>

<template>
  <div
    class="bg-default absolute inset-0 z-10 flex items-center justify-center overflow-hidden p-6 text-center text-5xl leading-tight font-semibold"
    :class="props.tone === 'warning' ? 'text-warning' : 'text-highlighted'"
    :title="props.name"
    data-dms-canvas-tile
  >
    <span
      class="line-clamp-2 [overflow-wrap:anywhere]"
      data-dms-canvas-tile-name
    >
      {{ props.name }}
    </span>
  </div>
</template>
