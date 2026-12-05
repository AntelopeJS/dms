<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
interface Props {
  mode: string;
}

const props = defineProps<Props>();

const L = {
  bg: "var(--color-on-media-overlay)",
  side: "var(--ui-color-neutral-100)",
  bar: "var(--ui-color-neutral-300)",
  barD: "color-mix(in srgb, var(--ui-color-neutral-300), var(--ui-color-neutral-400))",
};
const D = {
  bg: "var(--ui-color-neutral-900)",
  side: "var(--ui-color-neutral-950)",
  bar: "var(--ui-color-neutral-700)",
  barD: "var(--ui-color-neutral-600)",
};

interface PreviewVariant {
  frame: string;
  side: typeof L;
  main: typeof L;
}

const DEFAULT_VARIANT: PreviewVariant = { frame: L.side, side: L, main: D };

const MODE_VARIANTS: Record<Props["mode"], PreviewVariant> = {
  light: { frame: L.side, side: L, main: L },
  dark: { frame: D.side, side: D, main: D },
  system: DEFAULT_VARIANT,
};

const variant = computed(
  () => ownValue(MODE_VARIANTS, props.mode) ?? DEFAULT_VARIANT,
);
</script>

<template>
  <div
    class="flex gap-2 overflow-hidden p-2.5"
    :style="{ background: variant.frame }"
  >
    <!-- Sidebar -->
    <div
      class="flex w-[36%] flex-col gap-1.5 rounded-md p-2"
      :style="{ background: variant.side.side }"
    >
      <div class="mb-0.5 flex gap-0.75">
        <span class="size-[5px] rounded-full bg-(--ui-color-error-400)" />
        <span class="size-[5px] rounded-full bg-(--ui-color-warning-400)" />
        <span class="size-[5px] rounded-full bg-(--ui-color-success-400)" />
      </div>
      <div
        class="h-1.5 w-4/5 rounded-xs"
        :style="{ background: variant.side.bar }"
      />
      <div
        class="h-1.5 w-3/5 rounded-xs"
        :style="{ background: variant.side.bar }"
      />
      <div class="bg-primary h-1.5 w-1/2 rounded-xs" />
    </div>

    <!-- Main -->
    <div
      class="flex flex-1 flex-col gap-1.75 rounded-md p-2"
      :style="{ background: variant.main.bg }"
    >
      <div
        class="h-1.5 w-2/5 rounded-xs"
        :style="{ background: variant.main.barD }"
      />
      <div
        class="h-1.5 w-[90%] rounded-xs"
        :style="{ background: variant.main.bar }"
      />
      <div
        class="h-1.5 w-3/4 rounded-xs"
        :style="{ background: variant.main.bar }"
      />
      <div
        class="h-1.5 w-[85%] rounded-xs"
        :style="{ background: variant.main.bar }"
      />
    </div>
  </div>
</template>
