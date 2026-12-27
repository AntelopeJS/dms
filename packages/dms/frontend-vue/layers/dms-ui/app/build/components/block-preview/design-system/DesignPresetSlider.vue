<script setup lang="ts" generic="Choice extends string">
import { computed, nextTick, ref } from "vue";
import { isSameValue, snapped } from "../../../utils/designSystemEdits";

const GRID_COLUMNS = { 3: "grid-cols-3", 4: "grid-cols-4" } as const;

/**
 * A setting as named presets and a slider over them, with the presets marked
 * on the slider's track. The preset lit is the one the slider's value equals,
 * a drag included, and what the setting holds again once a commit settles,
 * written or refused. A preset gives the slider its value at once and
 * commits it. Dragging the slider previews each value without committing it,
 * and letting go commits the value let go on, snapped to the preset less than
 * one step from it, which lights that preset up; let go on the value it
 * started from, it drops the preview and commits nothing. A key that moves the slider
 * commits the value it moves to, unsnapped: a preset off the slider's steps
 * would hold the key back.
 */
const props = defineProps<{
  /** The setting's name, which the group and the slider carry. */
  label: string;
  /** The `data-dms-design-<name>` attribute of each preset's button. */
  name: string;
  /** The presets in order. */
  choices: readonly Choice[];
  /** The value each preset stands for. */
  presets: Readonly<Record<Choice, number>>;
  /** What the setting holds now: NaN when it is not a number the slider can show. */
  value: number;
  /** The range the slider runs over and its step. */
  scale: { min: number; max: number; step: number };
  unit: string;
  /** What the readout says of a value no preset equals. */
  customLabel: string;
  disabled: boolean;
  /** Commits a value, and settles once it is written or refused. */
  write: (value: number) => Promise<void>;
  /** Drops the value previewed, and settles once the writes under way did. */
  cancel: () => Promise<void>;
}>();
const emit = defineEmits<{ preview: [value: number] }>();

/** The value being made, until its commit settles. */
const made = ref<number>();
const shown = computed(() => made.value ?? props.value);
let moves = 0;

const picked = computed(
  () =>
    props.choices.find((choice) =>
      isSameValue(props.presets[choice], shown.value),
    ) ?? "custom",
);
const marks = computed(() =>
  props.choices.map((choice) => props.presets[choice]),
);
const columns = computed(
  () => GRID_COLUMNS[props.choices.length === 4 ? 4 : 3],
);
const readout = computed(() =>
  Number.isFinite(shown.value)
    ? `${Math.round(shown.value * 10) / 10} ${props.unit}`
    : "",
);
const onScale = computed(() =>
  Number.isFinite(shown.value) ? shown.value : props.scale.min,
);

/** Where a mark sits along the thumb's travel, as a CSS length. */
function markAt(value: number): string {
  const { min, max } = props.scale;
  return `calc(0.5rem + ${(value - min) / (max - min)} * (100% - 1rem))`;
}

function show(value: number): void {
  moves += 1;
  made.value = value;
}

async function settle(value: number, end: Promise<void>): Promise<void> {
  show(value);
  const move = moves;
  await end;
  if (move === moves) made.value = undefined;
}

let waiting: number | undefined;
let writing: Promise<void> | undefined;

async function writeLatest(): Promise<void> {
  while (waiting !== undefined) {
    const value = waiting;
    waiting = undefined;
    await props.write(value);
  }
  writing = undefined;
}

/** Commits `value`; of the values committed while a write is under way, only the last is written. */
function commit(value: number): Promise<void> {
  waiting = value;
  writing ??= writeLatest();
  return settle(value, writing);
}

async function dropPreview(): Promise<void> {
  await writing;
  await props.cancel();
}

function slid(value: number | number[] | undefined): void {
  const next = Array.isArray(value) ? value[0] : value;
  if (next === undefined) return;
  show(next);
  emit("preview", next);
}

/** Whether a pointer moves the slider, whose commit snaps to a preset beside it. */
let isDragged = false;
/** The value a drag starts from: letting go on it writes nothing. */
let dragStart = Number.NaN;

function pressed(): void {
  isDragged = true;
  dragStart = shown.value;
}

/** The slider signals a key's commit before the value the key moves to, which the commit waits for. */
async function keyed(): Promise<void> {
  if (isDragged) return;
  await nextTick();
  await commit(shown.value);
}

/** The end of a drag, which the slider does not signal when it lets go on the value it started from. */
async function letGo(): Promise<void> {
  if (!isDragged) return;
  isDragged = false;
  if (made.value === undefined) return;
  const value = snapped(shown.value, marks.value, props.scale.step);
  await (isSameValue(value, dragStart)
    ? settle(value, dropPreview())
    : commit(value));
}
</script>

<template>
  <div role="group" :aria-label="label">
    <div class="mb-1.5 flex items-baseline justify-between gap-2">
      <h3 class="text-muted text-xs font-medium">{{ label }}</h3>
      <span
        class="text-highlighted text-xs tabular-nums"
        :data-dms-design-readout="name"
      >
        <template v-if="picked === 'custom'">{{ customLabel }} ·</template>
        {{ readout }}
      </span>
    </div>
    <div class="grid gap-1.5" :class="columns">
      <UButton
        v-for="choice in choices"
        :key="choice"
        color="neutral"
        variant="ghost"
        class="text-2xs flex-col items-center gap-1.5 rounded-md py-2 font-normal ring ring-inset"
        :class="
          choice === picked
            ? 'bg-elevated ring-highlighted text-highlighted hover:bg-elevated font-medium'
            : 'ring-default text-muted hover:bg-elevated'
        "
        :aria-pressed="choice === picked"
        :disabled="disabled"
        v-bind="{ [`data-dms-design-${name}`]: choice }"
        @click="commit(presets[choice])"
      >
        <slot name="choice" :choice="choice" />
      </UButton>
    </div>
    <div
      class="relative isolate mt-3"
      :data-dms-design-slider="name"
      @pointerdown.capture="pressed"
      @pointerup="letGo"
      @lostpointercapture="letGo"
    >
      <USlider
        :model-value="onScale"
        :min="scale.min"
        :max="scale.max"
        :step="scale.step"
        :disabled="disabled"
        :ui="{ thumb: 'z-10' }"
        :aria-label="label"
        :aria-valuetext="readout"
        @update:model-value="slid"
        @change="keyed"
      />
      <span
        v-for="mark in marks"
        :key="mark"
        class="bg-default pointer-events-none absolute top-1/2 z-0 h-2 w-px -translate-x-1/2 -translate-y-1/2"
        :style="{ left: markAt(mark) }"
        aria-hidden="true"
        data-dms-design-slider-mark
      />
    </div>
  </div>
</template>
