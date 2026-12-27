<script setup lang="ts">
import {
  type HTMLAttributes,
  type Slot,
  computed,
  normalizeClass,
  ref,
} from "vue";
import { tv } from "../../build/utils/tv";
import { atomTheme } from "../../build/atoms/themeOverride";
import { fileMatchesAccept } from "../../build/utils/fileAccept";

interface DropZoneProps {
  /** The file types the picker offers and a drop keeps: `.png`, `image/png`, `image/*`, comma separated. */
  accept?: string;
  /** Takes several files; otherwise a drop keeps the first one that matches. */
  multiple?: boolean;
  /** Ignores drops and the picker, and dims the zone. */
  disabled?: boolean;
  /** Classes merged over the root's, a conflicting one replacing the root's own. */
  class?: HTMLAttributes["class"];
}

interface DropZoneSlots {
  /** What the zone shows; `dragging` is true while files are held over it. */
  default?: (props: { dragging: boolean }) => ReturnType<Slot>;
}

const props = withDefaults(defineProps<DropZoneProps>(), {
  accept: undefined,
  multiple: false,
  disabled: false,
  class: undefined,
});
const emit = defineEmits<{
  /** The files chosen in the picker, or dropped and matching `accept`. */
  select: [files: File[]];
  /** The dropped files `accept` leaves out, and those of the same drop `select` gave before. */
  refuse: [files: File[], selected: File[]];
}>();
defineSlots<DropZoneSlots>();

const theme = tv({
  slots: {
    root: "flex cursor-pointer items-center justify-center rounded-lg border-thin border-dashed border-accented transition-colors has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2",
    input: "sr-only",
  },
  variants: {
    dragging: {
      true: {
        root: "border-primary bg-(--dms-accent-tint) shadow-(--dms-halo-accent)",
      },
      false: { root: "hover:border-primary" },
    },
    disabled: {
      true: { root: "cursor-not-allowed opacity-50 hover:border-accented" },
    },
  },
});

const dropZone = atomTheme("dropZone", theme);
const picker = ref<HTMLInputElement>();
const dragging = ref(false);
let depth = 0;
const ui = computed(() =>
  dropZone({ dragging: dragging.value, disabled: props.disabled }),
);

function stopDragging() {
  depth = 0;
  dragging.value = false;
}

function onDragEnter() {
  if (props.disabled) return;
  depth += 1;
  dragging.value = true;
}

function onDragLeave() {
  if (props.disabled) return;
  depth = Math.max(0, depth - 1);
  if (depth === 0) dragging.value = false;
}

function onDrop(event: DragEvent) {
  stopDragging();
  if (props.disabled) return;
  const accepted: File[] = [];
  const refused: File[] = [];
  for (const file of event.dataTransfer?.files ?? []) {
    (fileMatchesAccept(file, props.accept) ? accepted : refused).push(file);
  }
  const kept = props.multiple ? accepted : accepted.slice(0, 1);
  if (kept.length > 0) emit("select", kept);
  if (refused.length > 0) emit("refuse", refused, kept);
}

function onPick() {
  const input = picker.value;
  if (!input) return;
  const picked = [...(input.files ?? [])];
  input.value = "";
  if (picked.length > 0) emit("select", picked);
}
</script>

<template>
  <label
    :class="ui.root({ class: normalizeClass(props.class) })"
    data-dms-atom="dropZone"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <input
      ref="picker"
      type="file"
      :class="ui.input()"
      :accept="accept"
      :multiple="multiple"
      :disabled="disabled"
      data-dms-atom="dropZone"
      @change="onPick"
    />
    <slot :dragging="dragging" />
  </label>
</template>
