<script setup lang="ts">
import type { MockupEditing } from "../../composables/block-preview/useMockupEditing";
import MockupEditOverlay from "./MockupEditOverlay.vue";

/** Wires edit mode's state onto the overlay it draws over the preview. */
const props = defineProps<{
  editing: MockupEditing;
  /** Another editor holds the block: its outline shows no selection. */
  isBlocked: boolean;
  /** How much the frame is shrunk on screen. */
  scale: number;
  /** The label of the Tune action on the selected block's toolbar, when its atom can be tuned. */
  tune?: string;
  /** The element the preview scrolls in. */
  viewport?: HTMLElement | null;
}>();
const emit = defineEmits<{ tune: [] }>();

const {
  selected,
  canMoveUp,
  canMoveDown,
  drag,
  placing,
  drop,
  text,
  selection,
  moveBy,
  duplicate,
  remove,
  dragOver,
  dropAt,
  hoverPlacing,
  placeAt,
  commitText,
} = props.editing;
</script>

<template>
  <MockupEditOverlay
    :selected="isBlocked ? undefined : selected"
    :can-move-up="canMoveUp"
    :can-move-down="canMoveDown"
    :is-dragging="!!drag"
    :is-placing="!!placing"
    :drop-line="drop?.line"
    :text="text"
    :scale="scale"
    :tune="tune"
    :viewport="viewport"
    @tune="emit('tune')"
    @move-up="moveBy(-1)"
    @move-down="moveBy(1)"
    @duplicate="duplicate"
    @remove="remove"
    @drag-start="
      drag = selection
        ? { kind: 'move', pointer: selection, type: selected?.label ?? '' }
        : undefined
    "
    @drag-end="drag = undefined"
    @drag-over="dragOver"
    @drag-leave="drop = undefined"
    @drop="dropAt"
    @place-hover="hoverPlacing"
    @place="placeAt"
    @text-commit="commitText"
    @text-cancel="text = undefined"
  />
</template>
