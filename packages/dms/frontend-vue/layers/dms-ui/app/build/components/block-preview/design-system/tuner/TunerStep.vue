<script setup lang="ts">
import { computed, onBeforeUnmount } from "vue";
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

const VALUE_KEYS: ReadonlySet<string> = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

let release: (() => void) | undefined;

function open(endsOn: readonly string[]): void {
  if (release) return;
  emit("start");
  const close = () => {
    for (const type of endsOn) window.removeEventListener(type, close);
    release = undefined;
    emit("end");
  };
  for (const type of endsOn) window.addEventListener(type, close);
  release = close;
}

function press(): void {
  open(["pointerup", "pointercancel"]);
}

function key(event: KeyboardEvent): void {
  if (VALUE_KEYS.has(event.key)) open(["keyup"]);
}

function blur(): void {
  release?.();
}

onBeforeUnmount(blur);

function input(next: number | number[] | undefined): void {
  const value = Array.isArray(next) ? next[0] : next;
  if (value !== undefined) emit("change", value);
}
</script>

<template>
  <div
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
      class="text-highlighted font-label relative me-3 text-xs tabular-nums"
      data-dms-tuner-readout
    >
      {{ readout }}
    </span>
    <USlider
      :ui="{ root: 'absolute inset-0 cursor-ew-resize opacity-0' }"
      :min="0"
      :max="count - 1"
      :step="1"
      :model-value="index"
      :aria-label="label"
      :aria-valuetext="readout"
      @pointerdown="press"
      @keydown="key"
      @focusout="blur"
      @update:model-value="input"
    />
  </div>
</template>
