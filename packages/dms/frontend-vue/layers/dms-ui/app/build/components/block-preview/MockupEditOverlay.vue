<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { useResizeObserver } from "@vueuse/core";
import type {
  PreviewFont,
  PreviewRect,
} from "../../utils/blockPreviewMessages";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/** The text being edited in place: where it is drawn, and how. */
interface InlineText {
  rect: PreviewRect;
  font: PreviewFont;
  value: string;
}

/**
 * What edit mode draws over the preview, from the boxes the preview reports:
 * the selected block's outline and toolbar, or the outline alone of a selected
 * item, whose block's actions are not its own, the drop line of a drag or of a
 * block armed from the catalog (which also takes the click that drops it),
 * and the input a double-clicked text is edited in. The frame is sized to its
 * content, so its boxes are this layer's coordinates as they are.
 */
const props = defineProps<{
  selected?: { rect: PreviewRect; label: string; isItem?: boolean };
  canMoveUp: boolean;
  canMoveDown: boolean;
  isDragging: boolean;
  /** A block armed from the catalog waits for a click on the page. */
  isPlacing?: boolean;
  dropLine?: PreviewRect;
  text?: InlineText;
  /** How much the frame is shrunk on screen: a pointer's offset is divided by it. */
  scale?: number;
  /** "Tune <atom>", when the click that selected the block landed on an atom of the design system. */
  tune?: string;
}>();
const emit = defineEmits<{
  moveUp: [];
  moveDown: [];
  duplicate: [];
  remove: [];
  dragStart: [];
  dragEnd: [];
  dragOver: [point: { x: number; y: number }];
  drop: [point: { x: number; y: number }];
  dragLeave: [];
  placeHover: [point: { x: number; y: number } | undefined];
  place: [point: { x: number; y: number }];
  textCommit: [value: string];
  textCancel: [];
  /** Opens the Components mode on the atom the click landed on. */
  tune: [];
}>();

const TOOLBAR_GAP_PX = 4;

const { t } = useI18n();
const draft = ref("");
const input = useTemplateRef<{ inputRef?: HTMLInputElement }>("input");
const layer = useTemplateRef<HTMLElement>("layer");
const toolbar = useTemplateRef<HTMLElement>("toolbar");
/** The layer's width in the page's pixels, and the toolbar's as laid out before its scale: both 0 until measured. */
const layerWidth = ref(0);
const toolbarWidth = ref(0);

function measure(): void {
  layerWidth.value = layer.value?.offsetWidth ?? 0;
  toolbarWidth.value = toolbar.value?.offsetWidth ?? 0;
}

useResizeObserver(layer, measure);
useResizeObserver(toolbar, measure);
let isSettled = false;

watch(
  () => props.text,
  async (text) => {
    draft.value = text?.value ?? "";
    isSettled = false;
    if (!text) return;
    await nextTick();
    input.value?.inputRef?.focus();
    input.value?.inputRef?.select();
  },
);

function box(rect: PreviewRect) {
  return {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  };
}

/** Above the block, kept at its true size however much the frame is shrunk, pulled left of the layer's edge so its last button stays on screen, and no wider than the layer is on screen, its label giving way. */
const toolbarStyle = computed(() => {
  const rect = props.selected?.rect;
  if (!rect) return {};
  const reach = layerWidth.value - toolbarWidth.value / (props.scale || 1);
  const left =
    layerWidth.value > 0 ? Math.max(0, Math.min(rect.x, reach)) : rect.x;
  return {
    left: `${left}px`,
    maxWidth:
      layerWidth.value > 0
        ? `${layerWidth.value * (props.scale || 1)}px`
        : undefined,
    top: `${rect.y - TOOLBAR_GAP_PX}px`,
    transform: `translateY(-100%) scale(${1 / (props.scale || 1)})`,
    transformOrigin: "bottom left",
  };
});

const textStyle = computed(() => {
  const text = props.text;
  if (!text) return {};
  return {
    ...box(text.rect),
    minWidth: `${Math.max(text.rect.width, 80)}px`,
    fontFamily: text.font.family,
    fontSize: text.font.size,
    fontWeight: text.font.weight,
    lineHeight: text.font.lineHeight,
    letterSpacing: text.font.letterSpacing,
    color: text.font.color,
    textAlign: text.font.align,
  };
});

function pointOf(event: MouseEvent) {
  const target = event.currentTarget;
  const origin =
    target instanceof Element
      ? target.getBoundingClientRect()
      : { left: 0, top: 0 };
  const scale = props.scale || 1;
  return {
    x: (event.clientX - origin.left) / scale,
    y: (event.clientY - origin.top) / scale,
  };
}

function onDragOver(event: DragEvent): void {
  event.preventDefault();
  emit("dragOver", pointOf(event));
}

function onDrop(event: DragEvent): void {
  event.preventDefault();
  emit("drop", pointOf(event));
}

function onPlace(event: MouseEvent): void {
  emit("place", pointOf(event));
}

function onPlaceHover(event: MouseEvent): void {
  emit("placeHover", pointOf(event));
}

function onHandleDragStart(event: DragEvent): void {
  event.dataTransfer?.setData("text/plain", props.selected?.label ?? "");
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  emit("dragStart");
}

function settle(commit: boolean): void {
  if (isSettled) return;
  isSettled = true;
  if (commit) emit("textCommit", draft.value);
  else emit("textCancel");
}
</script>

<template>
  <div
    ref="layer"
    class="pointer-events-none absolute inset-0"
    data-dms-mockup-overlay
  >
    <div
      v-if="isDragging"
      class="pointer-events-auto absolute inset-0"
      data-dms-mockup-drop-zone
      @dragover="onDragOver"
      @dragenter.prevent
      @dragleave="emit('dragLeave')"
      @drop="onDrop"
    />
    <div
      v-if="isPlacing"
      class="pointer-events-auto absolute inset-0 cursor-copy"
      data-dms-mockup-place-capture
      @pointermove="onPlaceHover"
      @pointerleave="emit('placeHover', undefined)"
      @click="onPlace"
    />
    <div
      v-if="dropLine && (isDragging || isPlacing)"
      class="bg-primary pointer-events-none absolute rounded-full"
      :style="box(dropLine)"
      data-dms-mockup-drop-line
    />
    <template v-if="selected">
      <div
        v-show="!isDragging"
        class="outline-primary pointer-events-none absolute rounded-md outline-2"
        :style="box(selected.rect)"
        data-dms-mockup-selection
      />
      <div
        v-if="!selected.isItem"
        ref="toolbar"
        class="border-primary/50 bg-default text-default absolute z-10 flex h-7 w-max items-center gap-0.5 rounded-md border px-1 shadow-sm"
        :class="
          isDragging ? 'pointer-events-none opacity-0' : 'pointer-events-auto'
        "
        :style="toolbarStyle"
        role="toolbar"
        :aria-label="t('dms.mockup.toolbar')"
        data-dms-mockup-toolbar
      >
        <span class="text-primary text-2xs max-w-40 truncate px-1 font-mono">
          {{ selected.label }}
        </span>
        <MockupShortcutTip :label="t('dms.mockup.drag')">
          <span
            class="text-muted hover:text-highlighted flex size-6 cursor-grab items-center justify-center"
            draggable="true"
            role="button"
            tabindex="-1"
            :aria-label="t('dms.mockup.drag')"
            data-dms-mockup-drag-handle
            @dragstart="onHandleDragStart"
            @dragend="emit('dragEnd')"
          >
            <UIcon name="i-ph-dots-six-vertical" class="size-4" />
          </span>
        </MockupShortcutTip>
        <UButton
          v-if="tune"
          size="xs"
          color="primary"
          variant="soft"
          icon="i-ph-sliders-horizontal"
          :label="tune"
          data-dms-mockup-tune
          @click="emit('tune')"
        />
        <MockupShortcutTip :label="t('dms.mockup.move_up')" shortcut="move_up">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-ph-arrow-up"
            :disabled="!canMoveUp"
            :aria-label="t('dms.mockup.move_up')"
            data-dms-mockup-move-up
            @click="emit('moveUp')"
          />
        </MockupShortcutTip>
        <MockupShortcutTip
          :label="t('dms.mockup.move_down')"
          shortcut="move_down"
        >
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-ph-arrow-down"
            :disabled="!canMoveDown"
            :aria-label="t('dms.mockup.move_down')"
            data-dms-mockup-move-down
            @click="emit('moveDown')"
          />
        </MockupShortcutTip>
        <MockupShortcutTip
          :label="t('dms.mockup.duplicate')"
          shortcut="duplicate"
        >
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-ph-copy"
            :aria-label="t('dms.mockup.duplicate')"
            data-dms-mockup-duplicate
            @click="emit('duplicate')"
          />
        </MockupShortcutTip>
        <MockupShortcutTip :label="t('dms.mockup.remove')" shortcut="remove">
          <UButton
            size="xs"
            color="error"
            variant="ghost"
            icon="i-ph-trash"
            :aria-label="t('dms.mockup.remove')"
            data-dms-mockup-remove
            @click="emit('remove')"
          />
        </MockupShortcutTip>
      </div>
    </template>
    <UInput
      v-if="text"
      ref="input"
      v-model="draft"
      variant="none"
      :ui="{
        root: 'contents',
        base: 'outline-primary bg-default pointer-events-auto absolute z-20 w-auto rounded-sm px-0.5 py-0 outline-2',
      }"
      :style="textStyle"
      :aria-label="t('dms.mockup.inline_text')"
      data-dms-mockup-inline-text
      @keydown.enter.prevent="settle(true)"
      @keydown.esc.prevent="settle(false)"
      @blur="settle(true)"
    />
  </div>
</template>
