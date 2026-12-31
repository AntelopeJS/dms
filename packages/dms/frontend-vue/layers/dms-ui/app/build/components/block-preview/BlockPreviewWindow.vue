<script setup lang="ts">
import { computed } from "vue";
import type { PreviewWindow } from "../../utils/blockPreview";

/**
 * The window a page state opens over its page, drawn open and still: a modal
 * over a scrim, a drawer or a side panel along the page's end, or a popover
 * under its header. Its blocks are the children of the node.
 */
const props = defineProps<{ window: PreviewWindow }>();

const LAYER = {
  modal:
    "inset-0 grid items-start justify-items-center bg-(--dms-scrim) p-6 pt-24",
  drawer: "inset-0 flex justify-end bg-(--dms-scrim)",
  panel: "inset-y-0 end-0 flex",
  popover: "top-16 end-6",
} as const;

const BOX = {
  modal: "w-full max-w-lg rounded-lg border-thin",
  drawer: "h-full w-full max-w-md border-s-thin",
  panel: "h-full w-96 border-s-thin",
  popover: "w-80 rounded-lg border-thin",
} as const;

const layer = computed(() => LAYER[props.window.type]);
const box = computed(() => BOX[props.window.type]);
</script>

<template>
  <div class="fixed z-50" :class="layer" :data-dms-preview-window="window.type">
    <section
      class="bg-default border-default flex flex-col gap-4 overflow-auto p-5 shadow-xl"
      :class="box"
      role="dialog"
      :aria-label="window.title"
    >
      <header class="flex items-start gap-3">
        <div class="min-w-0 flex-1">
          <h2 class="text-highlighted text-base font-semibold">
            {{ window.title }}
          </h2>
          <p v-if="window.description" class="text-muted mt-1 text-sm">
            {{ window.description }}
          </p>
        </div>
        <UIcon name="i-ph-x" class="text-muted size-5" aria-hidden="true" />
      </header>
      <div class="flex flex-col gap-4">
        <slot />
      </div>
    </section>
  </div>
</template>
