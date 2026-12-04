<script setup lang="ts">
import { computed } from "vue";
import TunerChanged from "./TunerChanged.vue";

/**
 * A slider over a closed scale, drawn as a filled bar with its name inside
 * and what the instance draws at its end. A native range input carries the
 * pointer and the keys, so it is reachable and labelled as a slider is. A
 * value the design system sets carries the changed mark, which resets it.
 */
const props = defineProps<{
  label: string;
  /** How many steps the scale has. */
  count: number;
  /** The step the instance draws now. */
  index: number;
  readout: string;
  /** Whether the value comes from the design system rather than the theme. */
  isSet: boolean;
}>();
const emit = defineEmits<{
  change: [index: number];
  start: [];
  end: [];
  reset: [];
}>();

const fill = computed(
  () => `${((props.index + 1) / Math.max(1, props.count)) * 100}%`,
);

function press(): void {
  emit("start");
  const release = () => {
    window.removeEventListener("pointerup", release);
    window.removeEventListener("pointercancel", release);
    emit("end");
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
}

function input(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  emit("change", Number(event.target.value));
}
</script>

<template>
  <label
    class="bg-elevated/60 ring-default focus-within:ring-primary relative flex h-9 items-center overflow-hidden rounded-lg ring-1 focus-within:ring-2"
    data-dms-tuner-step
  >
    <span
      class="pointer-events-none absolute inset-y-0 start-0 transition-[width] duration-75"
      :class="isSet ? 'bg-primary/20' : 'bg-accented/70'"
      :style="{ width: fill }"
    />
    <span class="text-default relative ms-3 text-sm">{{ label }}</span>
    <span class="relative ms-1 me-auto flex">
      <TunerChanged v-if="isSet" :label="label" @reset="emit('reset')" />
    </span>
    <span
      class="text-highlighted relative me-3 font-mono text-xs tabular-nums"
      data-dms-tuner-readout
    >
      {{ readout }}
    </span>
    <input
      class="absolute inset-0 cursor-ew-resize opacity-0"
      type="range"
      min="0"
      :max="count - 1"
      step="1"
      :value="index"
      :aria-label="label"
      :aria-valuetext="readout"
      @pointerdown="press"
      @keydown="emit('start')"
      @keyup="emit('end')"
      @input="input"
    />
  </label>
</template>
