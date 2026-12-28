<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";

/**
 * The spacing pad: across, the inline padding; up, the block padding, each
 * on its own closed scale. A drag or the arrow keys move the handle from
 * step to step, never between them. `start` and `end` frame one gesture.
 */
const props = defineProps<{
  /** How many steps each axis has. */
  columns: number;
  rows: number;
  /** The steps the instance draws now, from 0 at the bottom left. */
  x: number;
  y: number;
  /** What the instance draws now, in words. */
  label: string;
}>();
const emit = defineEmits<{
  change: [x: number, y: number];
  start: [];
  end: [];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system.tuner";

const pad = useTemplateRef<HTMLElement>("pad");
const isDragging = ref(false);
const EDGE = 0.08;
const at = (fraction: number): string =>
  `${(EDGE + fraction * (1 - 2 * EDGE)) * 100}%`;
const left = computed(() => at(props.x / Math.max(1, props.columns - 1)));
const top = computed(() => at(1 - props.y / Math.max(1, props.rows - 1)));
const fractionOf = (offset: number, size: number): number =>
  Math.min(1, Math.max(0, (offset / size - EDGE) / (1 - 2 * EDGE)));

function stepAt(event: PointerEvent): [number, number] {
  const box = pad.value?.getBoundingClientRect();
  if (!box) return [props.x, props.y];
  const across = fractionOf(event.clientX - box.left, box.width);
  const up = fractionOf(box.bottom - event.clientY, box.height);
  return [
    Math.round(across * (props.columns - 1)),
    Math.round(up * (props.rows - 1)),
  ];
}

function move(event: PointerEvent): void {
  const [x, y] = stepAt(event);
  if (x !== props.x || y !== props.y) emit("change", x, y);
}

function press(event: PointerEvent): void {
  if (event.button !== 0) return;
  pad.value?.setPointerCapture(event.pointerId);
  isDragging.value = true;
  emit("start");
  move(event);
}

function release(): void {
  if (!isDragging.value) return;
  isDragging.value = false;
  emit("end");
}

const KEYS = new Map<string, [number, number]>([
  ["ArrowLeft", [-1, 0]],
  ["ArrowRight", [1, 0]],
  ["ArrowUp", [0, 1]],
  ["ArrowDown", [0, -1]],
]);

function key(event: KeyboardEvent): void {
  const delta = KEYS.get(event.key);
  if (!delta) return;
  event.preventDefault();
  event.stopPropagation();
  const x = Math.min(props.columns - 1, Math.max(0, props.x + delta[0]));
  const y = Math.min(props.rows - 1, Math.max(0, props.y + delta[1]));
  emit("start");
  emit("change", x, y);
  emit("end");
}
</script>

<template>
  <div
    ref="pad"
    class="bg-elevated/60 ring-default focus-visible:ring-primary relative h-36 touch-none overflow-hidden rounded-lg ring outline-none select-none focus-visible:ring-2"
    :class="isDragging ? 'cursor-grabbing' : 'cursor-crosshair'"
    :style="{
      backgroundImage:
        'radial-gradient(circle, var(--ui-border-accented) 1px, transparent 1.2px)',
      backgroundSize: '12px 12px',
    }"
    role="slider"
    tabindex="0"
    :aria-label="t(`${K}.spacing`)"
    :aria-valuemin="0"
    :aria-valuemax="columns * rows - 1"
    :aria-valuenow="y * columns + x"
    :aria-valuetext="label"
    data-dms-tuner-pad
    @pointerdown="press"
    @pointermove="isDragging && move($event)"
    @pointerup="release"
    @pointercancel="release"
    @keydown="key"
  >
    <span
      class="text-dimmed text-2xs pointer-events-none absolute start-2 top-1.5"
    >
      {{ t(`${K}.pad_more_block`) }}
    </span>
    <span
      class="text-dimmed text-2xs pointer-events-none absolute end-2 top-1.5"
    >
      {{ t(`${K}.pad_more_both`) }}
    </span>
    <span
      class="text-dimmed text-2xs pointer-events-none absolute start-2 bottom-1.5"
    >
      {{ t(`${K}.pad_min`) }}
    </span>
    <span
      class="text-dimmed text-2xs pointer-events-none absolute end-2 bottom-1.5"
    >
      {{ t(`${K}.pad_more_inline`) }}
    </span>
    <span
      class="pointer-events-none absolute inset-y-0 w-px bg-(--ui-border-accented)"
      :style="{ left }"
    />
    <span
      class="pointer-events-none absolute inset-x-0 h-px bg-(--ui-border-accented)"
      :style="{ top }"
    />
    <span
      class="border-primary bg-default rounded-pill border-thick pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 shadow-md transition-[left,top] duration-75"
      :style="{ left, top }"
      data-dms-tuner-pad-handle
    />
  </div>
</template>
