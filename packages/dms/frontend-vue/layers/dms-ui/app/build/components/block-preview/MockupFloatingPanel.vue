<script setup lang="ts">
import type { VNode } from "vue";
import type { DrawerSide } from "../../composables/block-preview/useDrawerLayout";

/**
 * A panel that floats over the corner of a canvas, next to the drawer on its
 * side: a header with the panel's title and a ✕, and a body that scrolls. It is
 * 340 px wide and at most 70% of the window tall, with no rail and no resize
 * edge. Only the ✕ and Escape close it: a click elsewhere leaves it open. Its
 * owner draws it inside a container that is positioned.
 */
const props = defineProps<{
  /** The canvas corner it floats at, on the side of the drawer next to it. */
  side: DrawerSide;
  title: string;
  /** What the ✕ is named. */
  closeLabel: string;
  /** Floats below a banner that covers the top of the canvas, instead of over it. */
  isLowered?: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
defineSlots<{
  default: () => VNode[];
}>();
</script>

<template>
  <aside
    class="bg-default border-default border-thin absolute z-50 flex max-h-[70dvh] w-85 flex-col rounded-lg shadow-lg"
    :class="[
      props.side === 'left' ? 'start-3' : 'end-3',
      props.isLowered ? 'top-12' : 'top-3',
    ]"
    :aria-label="title"
    data-dms-chrome
    :data-dms-floating-panel="props.side"
  >
    <header
      class="border-default border-b-thin flex shrink-0 items-center gap-2 px-3 py-2"
    >
      <h2
        class="text-highlighted min-w-0 flex-1 truncate text-sm font-semibold"
        data-dms-floating-panel-title
      >
        {{ title }}
      </h2>
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-x"
        :aria-label="closeLabel"
        data-dms-floating-panel-close
        @click="emit('close')"
      />
    </header>
    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <slot />
    </div>
  </aside>
</template>
